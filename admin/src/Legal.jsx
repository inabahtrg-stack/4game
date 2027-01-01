import React from 'react';
import { lang, tr } from './i18n';

// Who runs this site. Set both on Vercel before a public launch.
const NAME = process.env.REACT_APP_OPERATOR_NAME;
const CONTACT = process.env.REACT_APP_OPERATOR_CONTACT;

const who = {
  en: [
    `${NAME ? `4Game is made by A.N.Q Enterprise and run by ${NAME}.` : '4Game is made by A.N.Q Enterprise.'} The organiser of each tournament decides which teams take part and handles their registrations.`,
    CONTACT ? `Contact: ${CONTACT}. You can also ask the organiser of your tournament.` : 'For any question about your data, ask the organiser of your tournament, the person who gave you the registration link.'
  ],
  ms: [
    `${NAME ? `4Game dibangunkan oleh A.N.Q Enterprise dan dikendalikan oleh ${NAME}.` : '4Game dibangunkan oleh A.N.Q Enterprise.'} Penganjur setiap kejohanan menentukan pasukan yang menyertai dan mengurus pendaftaran mereka.`,
    CONTACT ? `Hubungi: ${CONTACT}. Anda juga boleh bertanya kepada penganjur kejohanan anda.` : 'Untuk sebarang soalan tentang data anda, tanya penganjur kejohanan anda, iaitu orang yang memberi anda pautan pendaftaran.'
  ]
};

// Each part is a heading, then paragraphs (text) and lists (arrays).
const TEXT = {
  privacy: {
    en: ['Privacy notice', [
      ['Who we are', ...who.en],
      ['What we collect, and why', [
        'Team registration: team name, contact person and phone number. The organiser needs them to check the team and reach you. Without them, a team cannot register.',
        'Optional in registration: state or city, email and player names or numbers. You can leave these out.',
        'Matches: the referee can record which player scored or got a card, for the match page and the statistics.',
        'Organiser and referee accounts: name, email, role and password. The password is stored scrambled, so nobody can read it.',
        'The date you agreed to this notice when you registered a team.'
      ]],
      ['Who can see it', [
        'Everyone: team names, state or city, player names, results, player statistics and the referee’s name.',
        'Only the organiser and the site admins: contact person, phone and email.',
        'Companies that host the site: Vercel (pages), Render (server) and MongoDB Atlas (database). They also receive your internet (IP) address, as every website host does. Their computers may be outside Malaysia.'
      ], 'We do not sell your data. There are no adverts, no tracking and no cookies. When you press a WhatsApp share button, WhatsApp opens with a text that you can check before you send it.'],
      ['Players under 18', 'A parent or guardian must agree before a young player’s name is entered. We suggest only a first name or a shirt number for junior teams.'],
      ['What stays on your phone', 'The site saves these in your browser: your language, your sign-in, matches you opened, scores waiting for internet, and the pages of the site so that they open offline. Signing out removes the sign-in. Clearing the site data in your browser removes everything.'],
      ['How long we keep it', 'Tournament data stays until the organiser deletes the tournament or someone asks us to delete it. An account stays until an admin deletes it. Nothing is deleted automatically by date.'],
      ['Your rights', 'You can ask to see your data, correct it, delete it, or stop us using it. A player can ask to have only their own name removed. Scores and results stay, without the name.']
    ]],
    ms: ['Notis privasi', [
      ['Siapa kami', ...who.ms],
      ['Maklumat yang kami kumpul dan sebabnya', [
        'Pendaftaran pasukan: nama pasukan, orang untuk dihubungi dan nombor telefon. Penganjur memerlukannya untuk menyemak pasukan dan menghubungi anda. Tanpa maklumat ini, pasukan tidak boleh didaftarkan.',
        'Tidak wajib semasa pendaftaran: negeri atau bandar, e-mel dan nama atau nombor pemain. Anda boleh biarkan kosong.',
        'Perlawanan: pengadil boleh mencatat pemain yang menjaringkan mata atau menerima kad, untuk halaman perlawanan dan statistik.',
        'Akaun penganjur dan pengadil: nama, e-mel, peranan dan kata laluan. Kata laluan disimpan dalam bentuk yang disulitkan, jadi tiada sesiapa boleh membacanya.',
        'Tarikh anda bersetuju dengan notis ini semasa mendaftarkan pasukan.'
      ]],
      ['Siapa yang boleh melihatnya', [
        'Semua orang: nama pasukan, negeri atau bandar, nama pemain, keputusan, statistik pemain dan nama pengadil.',
        'Penganjur dan admin laman sahaja: orang untuk dihubungi, telefon dan e-mel.',
        'Syarikat yang mengehos laman ini: Vercel (halaman), Render (pelayan) dan MongoDB Atlas (pangkalan data). Mereka juga menerima alamat internet (IP) anda, seperti semua pengehos laman web. Komputer mereka mungkin berada di luar Malaysia.'
      ], 'Kami tidak menjual data anda. Tiada iklan, tiada penjejakan dan tiada kuki. Apabila anda menekan butang kongsi WhatsApp, WhatsApp dibuka dengan teks yang boleh anda semak sebelum dihantar.'],
      ['Pemain bawah 18 tahun', 'Ibu bapa atau penjaga mesti bersetuju sebelum nama pemain muda dimasukkan. Untuk pasukan remaja, kami cadangkan nama pertama atau nombor jersi sahaja.'],
      ['Apa yang disimpan dalam telefon anda', 'Laman ini menyimpan perkara berikut dalam pelayar anda: bahasa pilihan, log masuk, perlawanan yang anda buka, skor yang menunggu internet, dan halaman laman ini supaya boleh dibuka tanpa internet. Log keluar akan membuang maklumat log masuk. Memadam data laman dalam pelayar akan membuang semuanya.'],
      ['Berapa lama kami menyimpannya', 'Data kejohanan disimpan sehingga penganjur memadam kejohanan itu atau ada orang meminta kami memadamnya. Akaun disimpan sehingga admin memadamnya. Tiada data yang dipadam secara automatik mengikut tarikh.'],
      ['Hak anda', 'Anda boleh minta untuk melihat, membetulkan atau memadam data anda, atau meminta kami berhenti menggunakannya. Pemain boleh minta supaya namanya sahaja dibuang. Skor dan keputusan kekal tanpa nama itu.']
    ]]
  },
  terms: {
    en: ['Terms of use', [
      ['Using 4Game', '4Game helps organisers run rugby tournaments. Fans and teams can use it without an account. Payments are not handled here.'],
      ['Organisers', [
        'The organiser owns the event data and the results they enter, and is responsible for them.',
        'The organiser decides on entry, the rules of play, results and any dispute.',
        'The organiser uses contact details only for the tournament, and acts on requests to correct or delete them.'
      ]],
      ['Teams and referees', [
        'Give true details, and only details you are allowed to share.',
        'Do not register a team as a joke or in someone else’s name.',
        'Keep your password to yourself.'
      ]],
      ['Sponsors', 'The organiser must have permission to show a sponsor’s name and logo.'],
      ['The service', 'We provide the service as it is. It can be slow, offline or wrong at times, so organisers should keep their own copy of important results. Nothing here removes rights that the law gives you.'],
      ['Contact', who.en[1]]
    ]],
    ms: ['Terma penggunaan', [
      ['Menggunakan 4Game', '4Game membantu penganjur mengurus kejohanan ragbi. Penyokong dan pasukan boleh menggunakannya tanpa akaun. Tiada pembayaran dibuat di sini.'],
      ['Penganjur', [
        'Penganjur memiliki data acara dan keputusan yang dimasukkannya, dan bertanggungjawab ke atasnya.',
        'Penganjur menentukan penyertaan, peraturan permainan, keputusan dan sebarang pertikaian.',
        'Penganjur menggunakan maklumat hubungan untuk kejohanan sahaja, dan bertindak apabila ada permintaan untuk membetulkan atau memadamnya.'
      ]],
      ['Pasukan dan pengadil', [
        'Beri maklumat yang benar, dan hanya maklumat yang anda dibenarkan kongsi.',
        'Jangan daftar pasukan untuk main-main atau atas nama orang lain.',
        'Simpan kata laluan anda sendiri.'
      ]],
      ['Penaja', 'Penganjur mesti mendapat kebenaran untuk menunjukkan nama dan logo penaja.'],
      ['Perkhidmatan', 'Kami menyediakan perkhidmatan ini seadanya. Ada kalanya ia mungkin perlahan, tidak dapat dibuka atau tersilap, jadi penganjur perlu menyimpan salinan keputusan penting sendiri. Terma ini tidak menghapuskan hak anda di sisi undang-undang.'],
      ['Hubungi', who.ms[1]]
    ]]
  }
};

export default function Legal({ page }) {
  const [title, parts] = TEXT[page][lang];
  return (
    <article className="legal">
      <h1>{title}</h1>
      {parts.map(([heading, ...body]) => (
        <section key={heading}>
          <h2>{heading}</h2>
          {body.map((x, i) => (Array.isArray(x) ? <ul key={i}>{x.map((line) => <li key={line}>{line}</li>)}</ul> : <p key={i}>{x}</p>))}
        </section>
      ))}
    </article>
  );
}

export const LegalLinks = () => (
  <nav className="legal-links" aria-label={`${tr('Privacy notice')}, ${tr('Terms of use')}`}>
    <a href="#/privacy">{tr('Privacy notice')}</a>
    <a href="#/terms">{tr('Terms of use')}</a>
  </nav>
);
