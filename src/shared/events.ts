export interface ServerInfo {
  name?: string; map?: string; mapSize?: number; wipeTime?: number;
  players?: number; maxPlayers?: number; queuedPlayers?: number; seed?: number;
}
export interface GameTime { dayLengthMinutes?: number; timeScale?: number; sunrise?: number; sunset?: number; time?: number }
export interface TeamMember {
  steamId?: string; name?: string; x?: number; y?: number;
  isOnline?: boolean; isAlive?: boolean; spawnTime?: number; deathTime?: number;
}
export interface Team { leaderSteamId?: string; members?: TeamMember[] }
export interface ChatMessage { steamId?: string; name?: string; message?: string; color?: string; time?: number }
export interface DeviceState {
  value?: boolean; items?: { itemId?: number; quantity?: number; itemIsBlueprint?: boolean }[];
  capacity?: number; hasProtection?: boolean; protectionExpiry?: number;
}
export type DeviceKind = "switch" | "alarm" | "storage";
export interface Clan { clanId?: string; name?: string; motd?: string; color?: number; members?: { steamId?: string; online?: boolean }[] }
export interface MapInfo { width?: number; height?: number; oceanMargin?: number; monuments?: { token?: string; x?: number; y?: number }[] }

export type RelayEvent = { at: number } & (
  | { type: "info"; data: ServerInfo }
  | { type: "time"; data: GameTime }
  | { type: "map"; data: MapInfo }
  | { type: "team"; data: Team }
  | { type: "chatHistory"; data: ChatMessage[] }
  | { type: "chat"; data: ChatMessage }
  | { type: "device"; data: { entityId: number; kind?: DeviceKind; state: DeviceState } }
  | { type: "clan"; data: Clan }
);

/** One POST from the extension to the bot. `connected` is the web app's own link to Rust+. */
export interface RelayBatch { version: 1; serverId: string; connected: boolean; events: RelayEvent[] }
