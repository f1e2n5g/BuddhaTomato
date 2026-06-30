/// <reference types="@cloudflare/workers-types" />

export interface Bindings {
  ASSETS: Fetcher;
  DB: D1Database;
  MUSIC: R2Bucket;
  SESSION_SECRET: string;        // wrangler secret
  COOKIE_NAME: string;           // from vars
  TRACK_PSEUDO_PREFIX: string;   // from vars
  MINIMAX_API_KEY?: string;      // wrangler secret (optional)
  MINIMAX_API_BASE: string;      // from vars
  MINIMAX_MUSIC_MODEL: string;   // from vars
  MINIMAX_CHAT_MODEL: string;    // from vars
}

export type Variables = {
  userId: string;
  isAdmin: boolean;
};
