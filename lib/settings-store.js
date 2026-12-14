import { get, put } from '@vercel/blob';

const pathFor = (application, guild) => `onboarder/${application}/${guild}.json`;

export const blobSettings = {
  async read(application, guild) {
    const blob = await get(pathFor(application, guild), { access: 'private', useCache: false });
    if (blob === null) return null;
    if (blob.statusCode !== 200) throw new Error('Could not read the saved welcome configuration.');
    return new Response(blob.stream).json();
  },

  async write(application, guild, settings) {
    await put(pathFor(application, guild), JSON.stringify(settings), {
      access: 'private',
      addRandomSuffix: false,
      allowOverwrite: true,
      contentType: 'application/json',
    });
  },
};
