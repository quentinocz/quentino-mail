import SwiftUI
import UIKit
import UserNotifications

/**
 Vstupní bod aplikace.

 Rozhraní je totéž, které běží na počítači — React sestavený Vitem, tady
 hostovaný ve `WKWebView`. Nativně je napsané všechno, co na desktopu dělal
 Electron: pošta, databáze, soubory, klíčenka. Díky tomu má iPad stejné
 obrazovky i logiku jako Mac a opravy se nepíšou dvakrát.
 */
/**
 Delegát kvůli probouzení na pozadí.

 `BGTaskScheduler` chce mít obsluhu zaregistrovanou do konce startu aplikace;
 pozdější registrace skončí výjimkou. V čistém SwiftUI na to není háček, tak
 se sem přidává tenhle jeden.
 */
final class AppDelegate: NSObject, UIApplicationDelegate, UNUserNotificationCenterDelegate {
    func application(
        _ application: UIApplication,
        didFinishLaunchingWithOptions options: [UIApplication.LaunchOptionsKey: Any]? = nil
    ) -> Bool {
        Background.register()
        Notify.requestPermission()
        Akce.register()
        UNUserNotificationCenter.current().delegate = self
        Push.start()
        return true
    }

    /**
     Klepnutí na vlastní notifikaci otevře zprávu, ne jen aplikaci.

     Adresa se otevře přes systém, i když míří do nás samotných — vrátí se pak
     `onOpenURL` ve `WindowGroup`, kde už ji zpracovává `Bridge.handleDeepLink`.
     Kdyby si ji delegát zpracoval sám, musel by si držet odkaz na most
     a řešit, že rozhraní ještě nemusí být načtené.
     */
    func userNotificationCenter(
        _ center: UNUserNotificationCenter,
        didReceive response: UNNotificationResponse,
        withCompletionHandler completionHandler: @escaping () -> Void
    ) {
        Task { @MainActor in
            // Odpověď na chat a „Zavolat" se vyřídí samy, zbytek otevře aplikaci
            if await Akce.handle(response) == false,
               let text = response.notification.request.content.userInfo["link"] as? String,
               let url = URL(string: text) {
                _ = await UIApplication.shared.open(url)
            }
            completionHandler()
        }
    }

    /**
     Push aplikaci na chvíli probudí i na pozadí: stáhne novou objednávku
     a přepíše čísla na widgetu, ať plocha neukazuje ranní stav.
     */
    func application(
        _ application: UIApplication,
        didReceiveRemoteNotification userInfo: [AnyHashable: Any],
        fetchCompletionHandler completionHandler: @escaping (UIBackgroundFetchResult) -> Void
    ) {
        Task {
            _ = await OrderFeed.refreshDue()
            await Widgets.refresh()
            completionHandler(.newData)
        }
    }

    func application(
        _ application: UIApplication,
        didRegisterForRemoteNotificationsWithDeviceToken deviceToken: Data
    ) {
        Push.received(deviceToken)
    }

    func application(
        _ application: UIApplication,
        didFailToRegisterForRemoteNotificationsWithError error: Error
    ) {
        Push.failed(error)
    }

    /// Bez tohohle by systém upozornění při otevřené aplikaci zahodil.
    func userNotificationCenter(
        _ center: UNUserNotificationCenter,
        willPresent notification: UNNotification,
        withCompletionHandler completionHandler: @escaping (UNNotificationPresentationOptions) -> Void
    ) {
        completionHandler([.banner, .list, .sound])
    }

    /// Odchod na pozadí je poslední chvíle, kdy si jde říct o další probuzení.
    func applicationDidEnterBackground(_ application: UIApplication) {
        Background.schedule()
    }
}

@main
struct QuentinoAppApp: App {
    @UIApplicationDelegateAdaptor(AppDelegate.self) private var delegate
    @StateObject private var bridge = Bridge()

    var body: some Scene {
        WindowGroup {
            WebHost(bridge: bridge)
                // Rozhraní kreslí přes **celou** obrazovku, i pod stavový
                // řádek. Když se horní bezpečná zóna nechala mimo webview,
                // zůstal nad ní tmavý pruh okna — a `env(safe-area-inset-top)`
                // uvnitř stránky bylo nulové, takže si CSS o odsazení ani
                // nemělo jak říct. Odsazení řeší rozhraní samo přes
                // `--safe-top`, tady se musí jen uvolnit místo.
                .ignoresSafeArea()
                .preferredColorScheme(nil)   // světlý i tmavý režim řídí systém
                .onOpenURL { url in bridge.handleDeepLink(url) }
                .task {
                    Scheduler.shared.start()
                    // Založí tabulky společného jádra dřív, než je někdo bude potřebovat
                    Task.detached(priority: .utility) { _ = try? await Jadro.shared.call("jadro:priprav") }
                    Background.schedule()
                }
        }
    }
}
