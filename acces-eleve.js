// ============================================
// ACCES-ELEVE — Dar Al-Kalimah
// Source unique de verite pour la duree d'acces, espaces Arabe et Darija.
//
// Donnees : emails_autorises/{id} = { email, espace:'darija' (absent = Arabe),
//   finAcces:'AAAA-MM-JJ' (dernier jour INCLUS) ou accesAVie:true, retire:true (retiree de la liste) }
//   Une fiche sans date reste OUVERTE (« a definir »). Seule la prof peut ecrire dans cette liste.
//
// Dans une page reservee, avant </head> :
//   <script type="module" src="/acces-eleve.js" data-espace="arabe"></script>
// Les pages Darija passent par darija-core.js, qui utilise les memes fonctions.
//
// Regle d'or : on ne ferme que sur une reponse CERTAINE de la base. Pas d'internet, Firebase
// muet ou en erreur = etat 'inconnu' = l'eleve continue, sans aucune redirection.
// ============================================
import { initializeApp, getApps } from "https://www.gstatic.com/firebasejs/10.12.0/firebase-app.js";
import { getAuth, onAuthStateChanged } from "https://www.gstatic.com/firebasejs/10.12.0/firebase-auth.js";
import { getFirestore, doc, getDoc, collection, query, where, getDocs } from "https://www.gstatic.com/firebasejs/10.12.0/firebase-firestore.js";

const firebaseConfig = {
  apiKey: "AIzaSyBz5vRQUf4N7Px0YR4csyOlk72s1eOLLHQ",
  authDomain: "dar-al-kalimah.firebaseapp.com",
  projectId: "dar-al-kalimah",
  storageBucket: "dar-al-kalimah.firebasestorage.app",
  messagingSenderId: "472629258",
  appId: "1:472629258:web:29b755d38efe89421f1ff3"
};
const app = getApps().length ? getApps()[0] : initializeApp(firebaseConfig);
const auth = getAuth(app);
const db = getFirestore(app);

export const PROF_EMAIL = "sunfertity2080@gmail.com";
const JOURS_BANDEAU = 14;
const DELAI = 6000; // au-dela, on considere que Firebase ne repond pas

// --- Dates : toujours des textes 'AAAA-MM-JJ', a l'heure de Madrid ---
const enTexte = (d) => new Intl.DateTimeFormat('en-CA', { timeZone: 'Europe/Madrid', year: 'numeric', month: '2-digit', day: '2-digit' }).format(d);
export const aujourdhui = () => enTexte(new Date());
export const joursEntre = (a, b) => Math.round((Date.parse(b + 'T00:00:00Z') - Date.parse(a + 'T00:00:00Z')) / 86400000);
export const dateLisible = (j, langue = 'fr') => new Date(j + 'T00:00:00Z').toLocaleDateString(langue === 'es' ? 'es-ES' : 'fr-FR', { day: 'numeric', month: 'long', year: 'numeric', timeZone: 'UTC' });

// Date de fin d'une fiche, ou null si aucune (ou illisible : on ne coupe jamais par erreur).
export function finDe(fiche) {
  const f = fiche.finAcces;
  if (f && typeof f.toDate === 'function') return enTexte(f.toDate());
  return typeof f === 'string' && /^\d{4}-\d{2}-\d{2}$/.test(f) && !isNaN(Date.parse(f + 'T00:00:00Z')) ? f : null;
}
export const espaceDe = (fiche) => (fiche.espace === 'darija' ? 'darija' : 'arabe');

// Etat d'une seule fiche : { etat:'ok'|'termine'|'retire', aVie, fin, restant }
export function etatFiche(fiche) {
  if (fiche.retire === true) return { etat: 'retire' };
  if (fiche.accesAVie === true) return { etat: 'ok', aVie: true };
  const fin = finDe(fiche);
  if (!fin) return { etat: 'ok' };
  const restant = joursEntre(aujourdhui(), fin);
  return { etat: restant >= 0 ? 'ok' : 'termine', fin, restant };
}

// Une adresse peut avoir plusieurs fiches : la plus favorable gagne.
function etatEspace(fiches, espace) {
  const liste = fiches.filter((f) => espaceDe(f) === espace);
  if (!liste.length) return { etat: 'absent', blocs: [] };
  const poids = (e) => (e.etat === 'retire' ? -2e9 : e.etat === 'ok' && e.fin === undefined ? 2e9 : e.restant);
  const actives = liste.filter((f) => f.retire !== true);
  const meilleur = liste.map(etatFiche).sort((a, b) => poids(b) - poids(a))[0];
  const blocs = (actives.length ? actives : liste).reduce((t, f) => t.concat(Array.isArray(f.blocs) ? f.blocs : []), []);
  return Object.assign({ blocs }, meilleur);
}

// Refuse une promesse trop lente, pour ne jamais laisser l'eleve devant une page bloquee.
export function avecDelai(promesse, ms = DELAI) {
  return new Promise((ok, non) => {
    const t = setTimeout(() => non(new Error('Firebase ne repond pas')), ms);
    promesse.then((v) => { clearTimeout(t); ok(v); }, (e) => { clearTimeout(t); non(e); });
  });
}
// Hors ligne, Firestore peut renvoyer une liste vide venant du cache : ce n'est PAS une reponse.
export function surServeur(snap) {
  if (snap.metadata && snap.metadata.fromCache) throw new Error('hors ligne');
  return snap;
}

const partout = (e, prof = false) => ({ prof, arabe: { etat: e, blocs: [] }, darija: { etat: e, blocs: [] } });

// Etat d'acces de l'utilisateur connecte. `espace` = celui que la page demande.
// etat : 'ok', 'termine', 'retire', 'absent' (jamais dans cette liste) ou 'inconnu' (pas de reponse).
export async function etatAcces(user, espace) {
  const mail = (user.email || '').trim().toLowerCase();
  if (mail === PROF_EMAIL) return partout('ok', true);
  if (navigator.onLine === false) return partout('inconnu');
  try {
    const snap = surServeur(await avecDelai(getDocs(query(collection(db, 'emails_autorises'), where('email', '==', mail)))));
    const fiches = snap.docs.map((d) => d.data());
    const res = { prof: false, arabe: etatEspace(fiches, 'arabe'), darija: etatEspace(fiches, 'darija') };
    if (res[espace].etat === 'ok') return res;
    // Avant de fermer : un compte de la collection profs n'est jamais bloque.
    try {
      if ((await avecDelai(getDoc(doc(db, 'profs', user.uid)))).exists()) return partout('ok', true);
    } catch (e) { if (e.code !== 'permission-denied') throw e; }
    return res;
  } catch (e) {
    console.error('acces-eleve — verification impossible, on laisse entrer :', e);
    return partout('inconnu');
  }
}

export const estFerme = (e) => e.etat === 'termine' || e.etat === 'retire' || e.etat === 'absent';

// Redirige vers la page douce. La promesse ne se termine jamais : la page appelante s'arrete la.
export function versAccesTermine(espace, e) {
  window.location.replace('/acces-termine.html?espace=' + espace + (e.etat === 'absent' ? '&r=hors' : ''));
  return new Promise(() => {});
}

// Bandeau discret, uniquement dans les 14 derniers jours. La croix le cache pour la journee.
export function bandeau(e, espace) {
  if (e.etat !== 'ok' || !e.fin || e.restant > JOURS_BANDEAU || document.getElementById('dak-fin-acces')) return;
  const cle = 'dak_bandeau_' + espace;
  try { if (localStorage.getItem(cle) === aujourdhui()) return; } catch (_) {}
  const b = document.createElement('div');
  b.id = 'dak-fin-acces';
  b.setAttribute('role', 'status');
  b.dir = 'ltr';
  b.style.cssText = 'position:fixed;left:50%;bottom:16px;transform:translateX(-50%);z-index:9998;width:max-content;max-width:calc(100vw - 24px);'
    + 'box-sizing:border-box;display:flex;align-items:center;gap:12px;background:#FFFFFF;color:#5D1828;border:1px solid #C8A462;border-radius:12px;'
    + 'padding:10px 6px 10px 16px;box-shadow:0 6px 20px rgba(93,24,40,0.18);font-family:Montserrat,sans-serif;text-align:left;line-height:1.4;';
  const texte = document.createElement('div');
  const ligne = (t, css) => { const d = document.createElement('div'); d.textContent = t; d.style.cssText = css; texte.appendChild(d); };
  ligne(e.restant === 0 ? 'Ton accès se termine ce soir.' : 'Ton accès se termine le ' + dateLisible(e.fin) + '.', 'font-size:0.82rem;font-weight:600;');
  ligne(e.restant === 0 ? 'Tu acceso termina esta noche.' : 'Tu acceso termina el ' + dateLisible(e.fin, 'es') + '.', 'font-size:0.76rem;font-style:italic;color:#6d5a5e;');
  const x = document.createElement('button');
  x.type = 'button';
  x.setAttribute('aria-label', 'Fermer · Cerrar');
  x.textContent = '×';
  x.style.cssText = 'flex:none;width:44px;height:44px;border:none;background:none;color:#5D1828;font-size:1.4rem;line-height:1;cursor:pointer;';
  x.addEventListener('click', () => { b.remove(); try { localStorage.setItem(cle, aujourdhui()); } catch (_) {} });
  b.append(texte, x);
  document.body.appendChild(b);
}

// --- Controle automatique des pages reservees (balise data-espace) ---
const balise = document.querySelector('script[data-espace]');
if (balise) {
  const espace = balise.dataset.espace;
  let fait = false;
  onAuthStateChanged(auth, async (user) => {
    if (fait) return;
    fait = true;
    if (!user) { window.location.replace('/auth.html'); return; }
    const e = (await etatAcces(user, espace))[espace];
    if (estFerme(e)) versAccesTermine(espace, e);
    else if (balise.hasAttribute('data-bandeau')) bandeau(e, espace);
  });
}
