import { requireNativeModule, requireNativeViewManager } from 'expo-modules-core';
import type { ComponentType } from 'react';
import type { NativeSyntheticEvent, StyleProp, ViewStyle } from 'react-native';

type Native = {
  /** true when the copy on the phone is new or changed */
  download(path: string, refresh: boolean): Promise<boolean>;
  has(paths: string[]): Promise<boolean[]>;
  readText(path: string): Promise<string | null>;
  login(password: string): Promise<boolean>;
  unlocked(): boolean;
  sizeOnDisk(): Promise<number>;
};
export const Arcade = requireNativeModule('Arcade') as Native;
export const ArcadeView = requireNativeViewManager('Arcade') as ComponentType<{
  path: string; script?: string; patches?: string[][]; style?: StyleProp<ViewStyle>;
  onExit?: (e: NativeSyntheticEvent<{ crashed?: boolean }>) => void;
}>;
