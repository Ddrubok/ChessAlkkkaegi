import { getSdk } from "../crazygames-sdk";
import { clearRoom } from "../crazygames-multiplayer";

export { init, isSdkAvailable, loadingFinished } from "../crazygames-sdk";
export const setAdControls = (_pause: () => void, _resume: () => void): void => {};
export const setBeforeAd = (_prepare: () => void): void => {};
export const isAdActive = (): boolean => false;

let playing = false;
let boundaryVersion = 0;

export const gameplay = {
  enter(_reason: string, resumeVersion?: number): void {
    const game = getSdk()?.game;
    if (!game || playing || (resumeVersion !== undefined && resumeVersion !== boundaryVersion)) return;
    playing = true;
    game.gameplayStart();
  },
  leave(reason: string): number | null {
    if (reason === "return-to-menu") clearRoom();
    const game = getSdk()?.game;
    if (!game) return null;
    const version = ++boundaryVersion;
    if (!playing) return null;
    playing = false;
    game.gameplayStop();
    return version;
  },
  beforeNewMatch: async (): Promise<void> => {},
};
