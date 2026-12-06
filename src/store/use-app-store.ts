import { create } from 'zustand';

type AppState = {
  /** When true every amount on screen is masked. Not persisted: GUESS that it starts off on each launch. */
  privacyMode: boolean;
  togglePrivacy: () => void;
  /** Bumped after any write so screens know to re-query. */
  dataVersion: number;
  bumpData: () => void;
  /** UPI notification access was on before and has since been turned off. */
  upiAccessLost: boolean;
  setUpiAccessLost: (v: boolean) => void;
  /** This week's spending is over the weekly goal: the app is in danger mode. */
  overGoal: boolean;
  setOverGoal: (v: boolean) => void;
};

export const useAppStore = create<AppState>((set) => ({
  privacyMode: false,
  togglePrivacy: () => set((s) => ({ privacyMode: !s.privacyMode })),
  dataVersion: 0,
  bumpData: () => set((s) => ({ dataVersion: s.dataVersion + 1 })),
  upiAccessLost: false,
  setUpiAccessLost: (v) => set({ upiAccessLost: v }),
  overGoal: false,
  setOverGoal: (v) => set({ overGoal: v }),
}));
