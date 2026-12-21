/** True inside the Android app (Capacitor), false in a browser or the installed web app. */
import { Capacitor } from '@capacitor/core';

export const isNative = () => Capacitor.isNativePlatform();
