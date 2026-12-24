// ============================================
// ACCES-PROF — duree d'acces cote prof : admin.html, darija-suivi.html, dashboard.html.
// Les eleves ne chargent jamais ce fichier ; les regles Firestore reservent l'ecriture a la prof.
// ============================================
import { doc, addDoc, updateDoc, getDocs, collection, query, where, serverTimestamp } from "https://www.gstatic.com/firebasejs/10.12.0/firebase-firestore.js";
import { PROF_EMAIL, aujourdhui, joursEntre, dateLisible, finDe, espaceDe, etatFiche } from "./acces-eleve.js";
export { espaceDe, etatFiche, dateLisible };

export const estFicheProf = (f) => String(f.email || '').toLowerCase() === PROF_EMAIL;

// Ajoute des mois a 'AAAA-MM-JJ' (31 aout + 6 mois = 28 ou 29 fevrier, jamais mars).
export function plusMois(jour, mois) {
  const [a, m, j] = jour.split('-').map(Number);
  const dernier = new Date(Date.UTC(a, m - 1 + mois + 1, 0)).getUTCDate();
  return new Date(Date.UTC(a, m - 1 + mois, Math.min(j, dernier))).toISOString().slice(0, 10);
}

// Texte affiche dans les listes de la prof.
export function libelleFin(f) {
  if (estFicheProf(f)) return 'Compte prof, jamais bloqué';
  const e = etatFiche(f);
  if (e.aVie) return 'À vie';
  if (!e.fin) return 'À définir';
  if (e.etat === 'termine') return 'Terminé le ' + dateLisible(e.fin);
  return 'Jusqu’au ' + dateLisible(e.fin);
}

// Choix de duree : 6 mois (par defaut), un an, a vie, date precise.
// depart : jour a partir duquel on compte. Renvoie { zone, valeur() } ; valeur() = null si la date est invalide.
export function choixDuree(depart, plus = '') {
  const zone = document.createElement('div');
  const champ = 'padding:10px 14px;border:1px solid #C8A462;border-radius:50px;background:#FFFFFF;color:#5D1828;font-family:Montserrat,sans-serif;font-size:16px;max-width:100%;min-height:44px;';
  zone.style.cssText = 'display:flex;flex-wrap:wrap;align-items:center;gap:8px;';
  const s = document.createElement('select');
  s.setAttribute('aria-label', 'Durée d’accès');
  s.style.cssText = champ;
  [['6', plus + '6 mois'], ['12', plus + 'Un an'], ['vie', 'À vie'], ['date', 'Une date précise']].forEach(([v, t]) => {
    const o = document.createElement('option'); o.value = v; o.textContent = t; s.appendChild(o);
  });
  const d = document.createElement('input');
  d.type = 'date'; d.min = aujourdhui(); d.setAttribute('aria-label', 'Dernier jour d’accès'); d.style.cssText = champ + 'display:none;';
  const apercu = document.createElement('span');
  apercu.style.cssText = 'font-size:0.8rem;color:#5D1828;flex-basis:100%;';
  const valeur = () => {
    if (s.value === 'vie') return { accesAVie: true, finAcces: null };
    const fin = s.value === 'date' ? d.value : plusMois(depart, Number(s.value));
    return finDe({ finAcces: fin }) && fin >= aujourdhui() ? { accesAVie: false, finAcces: fin } : null;
  };
  const maj = () => {
    d.style.display = s.value === 'date' ? '' : 'none';
    const v = valeur();
    apercu.textContent = !v ? 'Choisis une date à partir d’aujourd’hui.' : v.accesAVie ? 'Accès à vie.' : 'Dernier jour d’accès : ' + dateLisible(v.finAcces) + '.';
  };
  s.addEventListener('change', maj); d.addEventListener('input', maj); maj();
  zone.append(s, d, apercu);
  return { zone, valeur };
}

// Ajoute une eleve. Si elle avait ete retiree, on rouvre sa fiche : ses parties 2 et 3 sont conservees.
// Renvoie 'deja', 'remise' ou 'ajoutee'.
export async function ajouterAcces(db, email, espace, duree) {
  const snap = await getDocs(query(collection(db, 'emails_autorises'), where('email', '==', email)));
  const fiches = snap.docs.filter((d) => espaceDe(d.data()) === espace);
  if (fiches.some((d) => d.data().retire !== true)) return 'deja';
  if (fiches.length) {
    await updateDoc(doc(db, 'emails_autorises', fiches[0].id), { retire: false, remiseLe: serverTimestamp(), ...duree });
    return 'remise';
  }
  const fiche = { email, addedAt: serverTimestamp(), ...duree };
  if (espace === 'darija') { fiche.espace = 'darija'; fiche.blocs = []; }
  await addDoc(collection(db, 'emails_autorises'), fiche);
  return 'ajoutee';
}

// Retirer = l'eleve perd l'acces, mais sa fiche reste (rien n'est efface).
export const retirerAcces = (db, id) => updateDoc(doc(db, 'emails_autorises', id), { retire: true, retireLe: serverTimestamp() });

const bouton = (texte, classe) => { const b = document.createElement('button'); b.type = 'button'; b.className = classe; b.textContent = texte; return b; };

// Petite question sous un bouton (window.confirm est invisible dans l'appli installee).
function question(declencheur, contenu, texteOui, classes, action) {
  const z = document.createElement('div');
  z.setAttribute('role', 'alertdialog');
  z.style.cssText = 'flex-basis:100%;width:100%;max-width:min(560px, calc(100vw - 90px));margin-top:12px;text-align:left;white-space:normal;';
  const err = document.createElement('p'); err.style.cssText = 'font-size:0.8rem;color:#5D1828;font-weight:600;margin-top:8px;'; err.setAttribute('role', 'alert');
  const oui = bouton(texteOui, classes.oui), non = bouton('Annuler', classes.non);
  oui.style.margin = non.style.margin = '10px 8px 0 0';
  z.append(contenu, oui, non, err);
  const fermer = () => { z.remove(); declencheur.style.display = ''; };
  non.addEventListener('click', fermer);
  oui.addEventListener('click', async () => {
    oui.disabled = true; err.textContent = '';
    try { if ((await action()) === false) { oui.disabled = false; return; } fermer(); }
    catch (e) { oui.disabled = false; err.textContent = 'Impossible : ' + e.message; }
  });
  declencheur.style.display = 'none';
  return z;
}

// Boutons « Prolonger » et « Retirer » d'une fiche. ou : element ou afficher la question. apres(message) : recharger.
export function boutonsFiche(db, fiche, ou, classes, apres) {
  if (estFicheProf(fiche)) return [];
  const e = etatFiche(fiche), espace = espaceDe(fiche) === 'darija' ? 'Darija' : 'Arabe';
  const p = bouton(e.aVie ? 'Modifier' : e.fin ? 'Prolonger' : 'Définir la fin', classes.oui);
  p.addEventListener('click', () => {
    // On prolonge a partir de la fin actuelle si elle n'est pas passee, sinon a partir d'aujourd'hui.
    const c = choixDuree(e.fin && joursEntre(aujourdhui(), e.fin) > 0 ? e.fin : aujourdhui(), e.fin ? '+ ' : '');
    ou.appendChild(question(p, c.zone, 'Enregistrer', classes, async () => {
      const v = c.valeur(); if (!v) return false;
      await updateDoc(doc(db, 'emails_autorises', fiche.id), v);
      await apres(fiche.email + ' : ' + (v.accesAVie ? 'accès à vie' : 'accès jusqu’au ' + dateLisible(v.finAcces)) + '.');
    }));
  });
  const r = bouton('Retirer', classes.non);
  r.addEventListener('click', () => {
    const t = document.createElement('p'); t.style.fontSize = '0.82rem';
    t.textContent = 'Retirer ' + fiche.email + ' de la liste ' + espace + ' ? Elle n’aura plus accès à l’espace ' + espace + '. Rien n’est effacé : si tu la remets, elle retrouve tout.';
    ou.appendChild(question(r, t, 'Oui, retirer', classes, async () => { await retirerAcces(db, fiche.id); await apres(fiche.email + ' retirée de la liste ' + espace + '.'); }));
  });
  return [p, r];
}
