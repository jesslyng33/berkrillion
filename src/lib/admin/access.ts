/**
 * Who may open the /admin pages: only `npm run dev` on a machine whose .env.local holds the Supabase keys (the pages
 * read player data and the answer bank from Supabase). On the deployed site they are always a 404, with no key or
 * setting that opens them, so nothing public ever serves them.
 */
export function adminAllowed(env: { NODE_ENV?: string } = process.env): boolean {
  return env.NODE_ENV === "development";
}
