import { requireNativeModule, requireNativeViewManager } from 'expo-modules-core';
import type { ComponentType } from 'react';
import type { NativeSyntheticEvent, StyleProp, ViewStyle } from 'react-native';

type Native = {
  /** true when the copy on the phone is new or changed; source fetches it from another place on the site */
  download(path: string, refresh: boolean, source: string | null): Promise<boolean>;
  has(paths: string[]): Promise<boolean[]>;
  readText(path: string): Promise<string | null>;
  login(password: string): Promise<boolean>;
  unlocked(): boolean;
  sizeOnDisk(): Promise<number>;
};
export type SaveEvent = { all: boolean; set: Record<string, string>; gone: string[] };
export const Arcade = requireNativeModule('Arcade') as Native;
export const ArcadeView = requireNativeViewManager('Arcade') as ComponentType<{
  path: string; script?: string; startScript?: string; patches?: string[][]; controls?: string[][]; style?: StyleProp<ViewStyle>;
  onExit?: (e: NativeSyntheticEvent<{ crashed?: boolean }>) => void;
  onSaves?: (e: NativeSyntheticEvent<SaveEvent>) => void;
  onRestored?: (e: NativeSyntheticEvent<{ ok: string[] }>) => void;
  onPad?: (e: NativeSyntheticEvent<{ connected: boolean }>) => void;
}>;
