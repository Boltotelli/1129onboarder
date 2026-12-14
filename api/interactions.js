import { waitUntil } from '@vercel/functions';
import { handleInteraction } from '../lib/onboarder.js';
import { blobSettings } from '../lib/settings-store.js';

export function POST(request) {
  return handleInteraction(request, { defer: waitUntil, store: blobSettings });
}
