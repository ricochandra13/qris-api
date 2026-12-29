import { crc16 } from '../src/qris.js';

// a made-up merchant, not a real QRIS
export const body =
  '000201' + '010211' +
  '26380015ID.CO.CONTOH.WW0215000000000000000' +
  '51440014ID.CO.QRIS.WWW0215ID00000000000000303UMI' +
  '52045812' + '5303360' + '5802ID' +
  '5911TOKO CONTOH' + '6006BEKASI' + '610517111';

export const seal = (text) => text + '6304' + crc16(text + '6304');

export const STATIC_QRIS = seal(body);
