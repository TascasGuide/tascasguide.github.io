/// <reference types="vite/client" />
/// <reference types="vite-plugin-pwa/client" />

interface ImportMetaEnv {
  /** Base URL of the reviews API (PostgREST). Leave unset to build the guide without reviews. */
  readonly VITE_COMMUNITY_URL?: string;
  /** Public API key, when the host asks for one (Supabase's "anon"/publishable key). */
  readonly VITE_COMMUNITY_KEY?: string;
}

interface ImportMeta {
  readonly env: ImportMetaEnv;
}
