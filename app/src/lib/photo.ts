import { ImageManipulator, SaveFormat } from 'expo-image-manipulator';
import * as ImagePicker from 'expo-image-picker';

/**
 * Receipt photos are resized so the long side is at most this many pixels:
 * big enough for the AI to read every line (it needs about 1500 px, see #5),
 * small enough to upload quickly.
 */
export const MAX_LONG_SIDE = 2000;
export const JPEG_QUALITY = 0.85;
/** Below this, products are often missed; the scan screen warns about it. */
export const MIN_LONG_SIDE = 1200;

export type Photo = { uri: string; width: number; height: number };

export type PickResult = { photo: Photo } | { cancelled: true } | { denied: true };

/** The resize needed to fit MAX_LONG_SIDE, or null if the photo is already small enough. */
export function resizeFor(width: number, height: number): { width: number } | { height: number } | null {
  if (Math.max(width, height) <= MAX_LONG_SIDE) return null;
  return width >= height ? { width: MAX_LONG_SIDE } : { height: MAX_LONG_SIDE };
}

/** Takes a photo with the camera or picks one from the gallery. */
export async function pickReceiptPhoto(source: 'camera' | 'gallery'): Promise<PickResult> {
  if (source === 'camera') {
    const permission = await ImagePicker.requestCameraPermissionsAsync();
    if (!permission.granted) return { denied: true };
  }
  const options: ImagePicker.ImagePickerOptions = { mediaTypes: 'images', quality: 1 };
  const result =
    source === 'camera'
      ? await ImagePicker.launchCameraAsync(options)
      : await ImagePicker.launchImageLibraryAsync(options);
  if (result.canceled || !result.assets[0]) return { cancelled: true };
  const { uri, width, height } = result.assets[0];
  return { photo: { uri, width, height } };
}

/** Resizes (if needed) and re-encodes as JPEG, the format the upload path expects. */
export async function prepareReceiptPhoto(photo: Photo): Promise<Photo> {
  const context = ImageManipulator.manipulate(photo.uri);
  const resize = resizeFor(photo.width, photo.height);
  if (resize) context.resize(resize);
  const image = await context.renderAsync();
  const saved = await image.saveAsync({ compress: JPEG_QUALITY, format: SaveFormat.JPEG });
  return { uri: saved.uri, width: saved.width, height: saved.height };
}
