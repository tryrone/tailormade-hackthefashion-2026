import { createContext, useContext } from 'react';

export type WelcomeArtFrame = { x: number; y: number; width: number; height: number };

/** Align the launch artwork with the actual welcome layout, including landscape and text scale. */
export const LaunchPresentation = createContext<{
  ready: boolean;
  registerArt: (frame: WelcomeArtFrame) => void;
  dismiss: () => void;
}>({ ready: true, registerArt: () => {}, dismiss: () => {} });

export const useLaunchPresentation = () => useContext(LaunchPresentation);
