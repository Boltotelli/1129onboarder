import { waitUntil } from '@vercel/functions';
import { handleInteraction } from '../lib/onboarder.js';

export function POST(request) {
  return handleInteraction(request, { defer: waitUntil });
}
