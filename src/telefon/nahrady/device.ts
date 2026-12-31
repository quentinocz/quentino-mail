import { h } from '../most';
const z = () => JSON.parse(h.zarizeni()) as { id: string; nazev: string; data: string; docasne: string };
export const deviceId = () => z().id;
export const deviceName = () => z().nazev;
export const deviceLabel = () => `${deviceName()} (${deviceId().slice(0, 8)})`;
export const setDeviceName = () => deviceName();
