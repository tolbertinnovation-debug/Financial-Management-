import { isNative } from '../native';

/**
 * Save a file. In a browser this downloads it; in the Android app (where web downloads don't work)
 * it writes the file to the app's cache and opens the share sheet, so it can go to Files, Drive, email…
 */
export async function download(filename: string, content: string, mime: string) {
  if (isNative()) {
    const [{ Filesystem, Directory, Encoding }, { Share }] = await Promise.all([import('@capacitor/filesystem'), import('@capacitor/share')]);
    const { uri } = await Filesystem.writeFile({ path: filename, data: content, directory: Directory.Cache, encoding: Encoding.UTF8 });
    await Share.share({ title: filename, files: [uri] }).catch(() => {
      /* closing the share sheet counts as an error; nothing to do */
    });
    return;
  }
  const url = URL.createObjectURL(new Blob([content], { type: mime }));
  const a = document.createElement('a');
  a.href = url;
  a.download = filename;
  document.body.appendChild(a);
  a.click();
  a.remove();
  setTimeout(() => URL.revokeObjectURL(url), 1000);
}
