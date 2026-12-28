/**
 * A DRAFT of the Terms of Service and the Privacy Policy, for the demo only (decision D-04 as revised 2026-12-22). It is NOT approved legal text: nobody in legal has read it, and it says so in its title and its first
 * paragraph. It only describes what the application and the backend do today, and its last section lists what legal still has to decide. Do not add promises here (how long data is kept, who is liable, which law applies).
 *
 * Only the mock API answers with it (handlers/legal.js). A real backend has its own text (backend/legal-content/), which nobody sees before an admin approved it.
 */
/** What each optional consent allows, in one sentence. A draft like the text below. */
export const DRAFT_CONSENT_TEXT = /* @__PURE__ */ Object.freeze({
  MARKETING_COMMUNICATIONS: { id: 'BIONS boleh mengirim info produk dan promosi lewat saluran notifikasi yang Anda pilih', en: 'BIONS may send product news and promotions through the notification channels you choose' },
  OPTIONAL_ANALYTICS: { id: 'BIONS boleh memakai data pemakaian aplikasi untuk memperbaiki layanan. Belum dipakai di versi ini.', en: 'BIONS may use data about how you use the app to improve the service. Not used in this version yet.' },
  PORTFOLIO_AI: { id: 'AI boleh membaca portofolio simulasi Anda untuk membuat analisis. Belum dipakai di versi ini.', en: 'AI may read your simulated portfolio to make an analysis. Not used in this version yet.' },
  ACCOUNT_LINK: { id: 'BIONS boleh menautkan akun Anda dengan layanan lain. Belum dipakai di versi ini.', en: 'BIONS may link your account to another service. Not used in this version yet.' },
  WONDR_IDENTITY_SHARE: { id: 'BIONS boleh berbagi identitas Anda dengan Wondr. Belum dipakai di versi ini.', en: 'BIONS may share your identity with Wondr. Not used in this version yet.' },
  WONDR_PORTFOLIO_DISPLAY: { id: 'Wondr boleh menampilkan portofolio simulasi Anda. Belum dipakai di versi ini.', en: 'Wondr may show your simulated portfolio. Not used in this version yet.' },
});

export const DRAFT_LEGAL_TEXT = /* @__PURE__ */ Object.freeze({
  terms: {
    id: {
      title: 'Ketentuan Layanan (draf)',
      intro: 'Ini draf untuk situs demo. Teks ini menjelaskan cara kerja aplikasi, belum diperiksa atau disetujui tim hukum, dan bukan perjanjian resmi.',
      sections: [
        { title: 'BIONS adalah simulasi', text: 'Semua saldo, order, keuntungan, dan kerugian di BIONS memakai uang virtual. BIONS tidak terhubung ke bursa, broker, atau rekening bank. Saldo virtual tidak bisa diuangkan.' },
        { title: 'Harga dan hasil latihan', text: 'Harga saham dan indeks di BIONS sintetis. Hasil latihan tidak menunjukkan hasil yang akan Anda dapat di pasar sungguhan.' },
        { title: 'Order simulasi', text: 'Order dibuat dalam lot (1 lot = 100 lembar) dengan harga limit dan berlaku untuk satu hari bursa. Order yang diterima belum tentu terisi. Saham dan dana diselesaikan dua hari bursa setelah transaksi (T+2). Biaya order juga simulasi.' },
        { title: 'Run simulasi', text: 'Memulai run baru menutup run yang sedang berjalan, dan ini tidak bisa diurungkan. Riwayat run lama tetap tersimpan.' },
        { title: 'Akun Anda', text: 'Jaga kerahasiaan sandi dan kode masuk Anda. Jangan membagikannya kepada siapa pun, termasuk orang yang mengaku dari tim BIONS. Masuk dari perangkat baru memerlukan kode dari email.' },
        { title: 'Riset dan komunitas', text: 'Riset dan tulisan di komunitas adalah bahan belajar, bukan saran untuk membeli atau menjual saham. Di komunitas, bahas idenya dan bukan orangnya, jangan menjanjikan untung, dan jangan membagikan data pribadi. Moderator dapat menahan atau menghapus tulisan yang melanggar.' },
        { title: 'Versi ketentuan', text: 'Persetujuan Anda dicatat untuk versi yang Anda baca. Versi baru tampil di halaman ini.' },
        { title: 'Yang belum ada di draf ini', text: 'Tim hukum masih perlu menentukan pihak penyelenggara, batas tanggung jawab, cara menutup akun, hukum yang berlaku, dan alamat kontak.' },
      ],
    },
    en: {
      title: 'Terms of Service (draft)',
      intro: 'This is a draft for the demo site. It explains how the application works, has not been checked or approved by a legal team, and is not an official agreement.',
      sections: [
        { title: 'BIONS is a simulation', text: 'Every balance, order, profit and loss in BIONS uses virtual money. BIONS is not connected to an exchange, a broker or a bank account. Virtual money can not be cashed out.' },
        { title: 'Prices and practice results', text: 'The stock and index prices in BIONS are synthetic. Practice results do not show what you would get in the real market.' },
        { title: 'Simulated orders', text: 'Orders are placed in lots (1 lot = 100 shares) at a limit price and are valid for one trading day. An accepted order may still not be filled. Shares and cash settle two trading days after the trade (T+2). The order fees are simulated too.' },
        { title: 'Simulation runs', text: 'Starting a new run closes the current one, and this can not be undone. The history of the old run is kept.' },
        { title: 'Your account', text: 'Keep your password and sign-in codes secret. Do not share them with anyone, including people who say they are from the BIONS team. Signing in from a new device needs a code from your email.' },
        { title: 'Research and community', text: 'Research and community posts are for learning. They are not advice to buy or sell a stock. In the community, discuss the idea and not the person, do not promise profits, and do not share personal data. Moderators can hold or remove posts that break these rules.' },
        { title: 'Versions of these terms', text: 'Your acceptance is recorded for the version you read. A new version is shown on this page.' },
        { title: 'Not in this draft yet', text: 'A legal team still has to decide who provides the service, the limits of liability, how an account is closed, which law applies and the contact address.' },
      ],
    },
  },
  privacy: {
    id: {
      title: 'Kebijakan Privasi (draf)',
      intro: 'Ini draf untuk situs demo. Teks ini menjelaskan data yang dipakai aplikasi, belum diperiksa atau disetujui tim hukum, dan bukan kebijakan resmi.',
      sections: [
        { title: 'Di situs demo ini', text: 'Data yang Anda isi hanya disimpan di memori tab browser ini dan hilang saat halaman dimuat ulang. Data itu tidak dikirim ke server BIONS. Pilihan bahasa dan tampilan disimpan di browser Anda. Jangan memakai sandi atau data pribadi yang sebenarnya.' },
        { title: 'Data yang disimpan layanan BIONS', text: 'Nama pengguna, email, dan hash sandi; perangkat dan waktu masuk; persetujuan Anda; jawaban dan hasil profil risiko; saldo, order, dan portofolio virtual; profil, tulisan, dan reaksi di komunitas; serta percakapan dengan Bantuan.' },
        { title: 'Untuk apa data dipakai', text: 'Untuk memproses masuk dan mengirim kode ke email Anda, menjalankan simulasi, menampilkan komunitas, memeriksa laporan, dan menjawab pertanyaan Anda ke Bantuan.' },
        { title: 'Yang dilihat pengguna lain', text: 'Pengguna lain melihat handle, nama, dan tulisan di profil komunitas Anda. Mereka tidak melihat nama pengguna, email, order, atau portofolio Anda.' },
        { title: 'Persetujuan opsional', text: 'Email pemasaran, analitik, dan pemakaian portofolio oleh AI masing-masing memerlukan persetujuan terpisah. Semuanya tidak aktif sebelum Anda menyetujuinya.' },
        { title: 'Yang belum ada di draf ini', text: 'Tim hukum masih perlu menentukan lama penyimpanan data, cara meminta salinan atau penghapusan data, pihak lain yang memproses data, dan alamat kontak.' },
      ],
    },
    en: {
      title: 'Privacy Policy (draft)',
      intro: 'This is a draft for the demo site. It explains which data the application uses, has not been checked or approved by a legal team, and is not an official policy.',
      sections: [
        { title: 'On this demo site', text: 'What you enter is kept only in the memory of this browser tab and is gone when the page reloads. It is not sent to a BIONS server. Your language and display choices are stored in your browser. Do not use a real password or real personal data.' },
        { title: 'Data the BIONS service stores', text: 'Username, email and a hash of the password; devices and sign-in times; your consents; the answers and result of the risk profile; virtual balances, orders and portfolio; your community profile, posts and reactions; and your conversations with Help.' },
        { title: 'What the data is used for', text: 'To sign you in and send codes to your email, run the simulation, show the community, review reports, and answer your questions to Help.' },
        { title: 'What other users see', text: 'Other users see the handle, name and posts of your community profile. They do not see your username, email, orders or portfolio.' },
        { title: 'Optional consents', text: 'Marketing emails, analytics and the use of your portfolio by AI each need a separate consent. All of them are off until you agree.' },
        { title: 'Not in this draft yet', text: 'A legal team still has to decide how long data is kept, how to ask for a copy or deletion of your data, which other parties process data, and the contact address.' },
      ],
    },
  },
});
