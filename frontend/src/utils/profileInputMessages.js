import { defineMessages } from '../i18n/translate.js';

/** The words of these screens, in both languages (src/i18n/README.md). */
export const PROFILE_INPUT_MESSAGES = defineMessages({
  id: {
    'handle.empty': 'Isi handle Anda',
    'handle.format': 'Gunakan {min} sampai {max} huruf kecil, angka, atau garis bawah (_)',
    'name.empty': 'Isi nama yang ditampilkan',
    'name.long': 'Nama terlalu panjang. Paling banyak {max} karakter (huruf khusus dan emoji dihitung lebih).',
    'bio.long': 'Bio terlalu panjang. Paling banyak {max} karakter.',
  },
  en: {
    'handle.empty': 'Enter your handle',
    'handle.format': 'Use {min} to {max} lowercase letters, digits or underscores (_)',
    'name.empty': 'Enter the name to show',
    'name.long': 'The name is too long. At most {max} characters (special letters and emoji count for more).',
    'bio.long': 'The bio is too long. At most {max} characters.',
  },
});
