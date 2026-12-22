/** Who is looking: the email (null when sign-in is off) and the games they may open. Shared by server and client. */
export interface Viewer {
  readonly email: string | null;
  /** Game ids the viewer may open. null: every game (AUTH_GAMES not set, or `*`). */
  readonly games: readonly string[] | null;
}

export const canOpenGame = (viewer: Viewer, gameId: string): boolean => viewer.games === null || viewer.games.includes(gameId);
