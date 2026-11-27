// Tes otomatis Firestore Rules Budget-Keluarga, dijalankan di Firebase Emulator (bukan Firebase asli).
// Cara pakai: npm install, lalu npm test
import { readFileSync } from 'node:fs';
import { test, before, after, beforeEach } from 'node:test';
import {
  initializeTestEnvironment, assertSucceeds, assertFails
} from '@firebase/rules-unit-testing';
import {
  doc, getDoc, setDoc, updateDoc, deleteDoc, collection, getDocs, addDoc, serverTimestamp, Timestamp
} from 'firebase/firestore';

let env;
const ADMIN = 'admin-uid', BARU = 'user-baru', AKTIF = 'user-aktif', LAMA = 'user-lama', NONAKTIF = 'user-nonaktif';
const email = uid => `${uid}@contoh.id`;
const as = uid => env.authenticatedContext(uid, { email: email(uid) }).firestore();
const anon = () => env.unauthenticatedContext().firestore();

before(async () => {
  env = await initializeTestEnvironment({
    projectId: 'demo-budget-keluarga',
    firestore: { rules: readFileSync(new URL('../firestore.rules', import.meta.url), 'utf8') }
  });
});
after(async () => { await env.cleanup(); });

beforeEach(async () => {
  await env.clearFirestore();
  await env.withSecurityRulesDisabled(async ctx => {
    const db = ctx.firestore();
    await setDoc(doc(db, 'admins', ADMIN), { note: 'admin' });
    await setDoc(doc(db, 'subscriptions', AKTIF), { active: true, plan: 'lifetime' });
    await setDoc(doc(db, 'subscriptions', NONAKTIF), { active: false });
    for (const uid of [AKTIF, LAMA, NONAKTIF]) {
      await setDoc(doc(db, 'users', uid, 'settings', 'categories'), { income: ['Salary'] });
      await setDoc(doc(db, 'users', uid, 'transactions', 't1'), { type: 'income', amount: 1000 });
    }
    await setDoc(doc(db, 'config', 'app'), { price: 49000 });
    await setDoc(doc(db, 'signups', NONAKTIF), { email: email(NONAKTIF), status: 'inactive' });
  });
});

// ---------- Tanpa login ----------
test('tanpa login: tidak bisa baca data keuangan, daftar tunggu, langganan, admin', async () => {
  const db = anon();
  await assertFails(getDoc(doc(db, 'users', AKTIF, 'transactions', 't1')));
  await assertFails(getDocs(collection(db, 'signups')));
  await assertFails(getDoc(doc(db, 'subscriptions', AKTIF)));
  await assertFails(getDoc(doc(db, 'admins', ADMIN)));
});
test('tanpa login: harga & cara bayar boleh dibaca, tapi tidak bisa diubah', async () => {
  await assertSucceeds(getDoc(doc(anon(), 'config', 'app')));
  await assertFails(setDoc(doc(anon(), 'config', 'app'), { price: 1 }));
});

// ---------- Data keuangan per pengguna ----------
test('pengguna hanya bisa baca data miliknya sendiri', async () => {
  await assertSucceeds(getDoc(doc(as(AKTIF), 'users', AKTIF, 'transactions', 't1')));
  await assertFails(getDoc(doc(as(AKTIF), 'users', LAMA, 'transactions', 't1')));
  await assertFails(getDocs(collection(as(AKTIF), 'users', LAMA, 'transactions')));
});
test('pengguna tidak bisa menulis ke data orang lain', async () => {
  await assertFails(setDoc(doc(as(AKTIF), 'users', LAMA, 'transactions', 'x'), { amount: 1 }));
  await assertFails(deleteDoc(doc(as(AKTIF), 'users', LAMA, 'transactions', 't1')));
});
test('admin TIDAK bisa membaca atau mengubah data keuangan pelanggan', async () => {
  await assertFails(getDoc(doc(as(ADMIN), 'users', AKTIF, 'transactions', 't1')));
  await assertFails(getDocs(collection(as(ADMIN), 'users', AKTIF, 'transactions')));
  await assertFails(setDoc(doc(as(ADMIN), 'users', AKTIF, 'transactions', 'x'), { amount: 1 }));
});

// ---------- Sistem berbayar ----------
test('akun aktif (sudah bayar) bisa menulis datanya sendiri', async () => {
  await assertSucceeds(addDoc(collection(as(AKTIF), 'users', AKTIF, 'transactions'), { amount: 5 }));
});
test('akun lama sebelum sistem berbayar tetap bisa menulis', async () => {
  await assertSucceeds(addDoc(collection(as(LAMA), 'users', LAMA, 'transactions'), { amount: 5 }));
});
test('akun baru yang belum bayar tidak bisa menulis data apa pun', async () => {
  const db = as(BARU);
  await assertFails(addDoc(collection(db, 'users', BARU, 'transactions'), { amount: 5 }));
  // celah "akun lama": membuat settings/categories sendiri supaya dianggap akun lama -> harus ditolak
  await assertFails(setDoc(doc(db, 'users', BARU, 'settings', 'categories'), { income: [] }));
});
test('akun yang dinonaktifkan admin tidak bisa menulis, tapi datanya tetap bisa dibaca', async () => {
  await assertFails(addDoc(collection(as(NONAKTIF), 'users', NONAKTIF, 'transactions'), { amount: 5 }));
  await assertSucceeds(getDoc(doc(as(NONAKTIF), 'users', NONAKTIF, 'transactions', 't1')));
});
test('pengguna tidak bisa mengaktifkan dirinya sendiri', async () => {
  await assertFails(setDoc(doc(as(BARU), 'subscriptions', BARU), { active: true, plan: 'lifetime' }));
  await assertFails(updateDoc(doc(as(NONAKTIF), 'subscriptions', NONAKTIF), { active: true }));
  await assertFails(setDoc(doc(as(BARU), 'admins', BARU), { x: 1 }));
});
test('pengguna bisa melihat status langganannya sendiri, bukan milik orang lain', async () => {
  await assertSucceeds(getDoc(doc(as(AKTIF), 'subscriptions', AKTIF)));
  await assertFails(getDoc(doc(as(BARU), 'subscriptions', AKTIF)));
});
test('admin bisa mengaktifkan dan menonaktifkan pelanggan', async () => {
  await assertSucceeds(setDoc(doc(as(ADMIN), 'subscriptions', BARU), { active: true, plan: 'lifetime', activatedAt: serverTimestamp() }));
  await assertSucceeds(setDoc(doc(as(ADMIN), 'subscriptions', AKTIF), { active: false }, { merge: true }));
});
test('daftar admin tidak bisa diintip', async () => {
  await assertSucceeds(getDoc(doc(as(ADMIN), 'admins', ADMIN)));
  await assertFails(getDoc(doc(as(BARU), 'admins', ADMIN)));
  await assertFails(getDocs(collection(as(ADMIN), 'admins')));
});

// ---------- Daftar tunggu (signups) ----------
const signupBaru = uid => ({ email: email(uid), status: 'pending', createdAt: serverTimestamp() });
test('akun baru bisa mendaftar ke daftar tunggu (sama seperti yang dilakukan app)', async () => {
  await assertSucceeds(setDoc(doc(as(BARU), 'signups', BARU), signupBaru(BARU)));
});
test('akun baru bisa mengirim konfirmasi bayar (sama seperti tombol WhatsApp)', async () => {
  const db = as(BARU);
  await assertSucceeds(setDoc(doc(db, 'signups', BARU), signupBaru(BARU)));
  await assertSucceeds(setDoc(doc(db, 'signups', BARU),
    { email: email(BARU), status: 'pending', confirmNote: 'transfer BCA', confirmedAt: serverTimestamp() }, { merge: true }));
});
test('konfirmasi bayar tetap bisa walau dokumen daftar tunggu belum ada', async () => {
  await assertSucceeds(setDoc(doc(as(BARU), 'signups', BARU),
    { email: email(BARU), status: 'pending', confirmNote: 'x', confirmedAt: serverTimestamp() }, { merge: true }));
});
test('tidak bisa mendaftar atas nama akun lain atau memakai email orang lain', async () => {
  await assertFails(setDoc(doc(as(BARU), 'signups', LAMA), signupBaru(LAMA)));
  await assertFails(setDoc(doc(as(BARU), 'signups', BARU), { ...signupBaru(BARU), email: 'bos@perusahaan.com' }));
});
test('tidak bisa mengubah status sendiri jadi aktif', async () => {
  await assertFails(setDoc(doc(as(BARU), 'signups', BARU), { ...signupBaru(BARU), status: 'active' }));
  await assertSucceeds(setDoc(doc(as(BARU), 'signups', BARU), signupBaru(BARU)));
  await assertFails(updateDoc(doc(as(BARU), 'signups', BARU), { status: 'active' }));
});
test('tidak bisa menambah kolom aneh, catatan terlalu panjang, atau tanggal palsu', async () => {
  const db = as(BARU);
  await assertFails(setDoc(doc(db, 'signups', BARU), { ...signupBaru(BARU), isAdmin: true }));
  await assertFails(setDoc(doc(db, 'signups', BARU), { ...signupBaru(BARU), confirmNote: 'x'.repeat(301) }));
  await assertFails(setDoc(doc(db, 'signups', BARU), { ...signupBaru(BARU), createdAt: Timestamp.fromDate(new Date('2020-01-01')) }));
  await assertSucceeds(setDoc(doc(db, 'signups', BARU), signupBaru(BARU)));
  await assertFails(updateDoc(doc(db, 'signups', BARU), { createdAt: Timestamp.fromDate(new Date('2020-01-01')) }));
});
test('daftar tunggu: pengguna hanya lihat miliknya, admin lihat semua', async () => {
  await assertSucceeds(setDoc(doc(as(BARU), 'signups', BARU), signupBaru(BARU)));
  await assertSucceeds(getDoc(doc(as(BARU), 'signups', BARU)));
  await assertFails(getDoc(doc(as(AKTIF), 'signups', BARU)));
  await assertFails(getDocs(collection(as(BARU), 'signups')));
  await assertSucceeds(getDocs(collection(as(ADMIN), 'signups')));
});
test('admin bisa mengubah status dan menghapus dari daftar tunggu', async () => {
  await assertSucceeds(setDoc(doc(as(BARU), 'signups', BARU), signupBaru(BARU)));
  await assertSucceeds(updateDoc(doc(as(ADMIN), 'signups', BARU), { status: 'active', activatedAt: serverTimestamp() }));
  await assertFails(updateDoc(doc(as(BARU), 'signups', BARU), { status: 'pending' }));
  await assertSucceeds(deleteDoc(doc(as(ADMIN), 'signups', BARU)));
});

// ---------- Harga & cara bayar ----------
test('hanya admin yang bisa mengubah harga & cara bayar', async () => {
  await assertFails(setDoc(doc(as(AKTIF), 'config', 'app'), { price: 1 }));
  await assertSucceeds(setDoc(doc(as(ADMIN), 'config', 'app'), { price: 59000 }, { merge: true }));
});

// ---------- Koleksi lain ----------
test('koleksi yang tidak diatur otomatis ditolak', async () => {
  await assertFails(setDoc(doc(as(AKTIF), 'lainnya', 'x'), { a: 1 }));
  await assertFails(getDoc(doc(as(ADMIN), 'lainnya', 'x')));
});
