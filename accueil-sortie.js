// ============================================
// ACCUEIL-SORTIE — lien « Se deconnecter / Cerrar sesión » en bas des deux accueils
// (index.html et darija-accueil.html), avec confirmation.
// Fenetre maison et non window.confirm : ce dernier est invisible dans la PWA installee.
// ============================================
import { getApp } from "https://www.gstatic.com/firebasejs/10.12.0/firebase-app.js";
import { getAuth, signOut } from "https://www.gstatic.com/firebasejs/10.12.0/firebase-auth.js";

const lien = document.getElementById('lien-sortie');

function confirmer() {
  return new Promise((resolve) => {
    const fond = document.createElement('div');
    fond.setAttribute('role', 'dialog');
    fond.setAttribute('aria-modal', 'true');
    fond.setAttribute('aria-labelledby', 'sortie-titre');
    fond.dir = 'ltr';
    fond.style.cssText = 'position:fixed;inset:0;z-index:99999;background:rgba(58,15,25,0.55);display:flex;'
      + 'align-items:center;justify-content:center;padding:20px;font-family:Montserrat,sans-serif;';
    fond.innerHTML = '<div style="background:#FFFFFF;border:1px solid #C8A462;border-radius:12px;max-width:340px;width:100%;padding:28px 22px;text-align:center;box-shadow:0 12px 30px rgba(93,24,40,0.3);">'
      + '<div id="sortie-titre" style="font-family:Cinzel,Georgia,serif;font-weight:600;font-size:1.05rem;color:#5D1828;">Se déconnecter ?</div>'
      + '<div style="font-size:0.88rem;font-style:italic;color:#888888;margin:4px 0 22px;">¿Cerrar sesión?</div>'
      + '<button type="button" data-oui style="display:block;width:100%;padding:12px;border-radius:50px;border:none;background:#5D1828;color:#FFFFFF;font:600 0.85rem Montserrat,sans-serif;cursor:pointer;">Se déconnecter · Cerrar sesión</button>'
      + '<button type="button" data-non style="display:block;width:100%;padding:12px;margin-top:10px;border-radius:50px;border:1px solid #C8A462;background:#FFFFFF;color:#5D1828;font:600 0.85rem Montserrat,sans-serif;cursor:pointer;">Annuler · Cancelar</button>'
      + '</div>';
    const fin = (reponse) => {
      document.removeEventListener('keydown', echap);
      fond.remove();
      lien.focus();
      resolve(reponse);
    };
    const echap = (e) => { if (e.key === 'Escape') fin(false); };
    fond.addEventListener('click', (e) => { if (e.target === fond) fin(false); });
    fond.querySelector('[data-oui]').addEventListener('click', () => fin(true));
    fond.querySelector('[data-non]').addEventListener('click', () => fin(false));
    document.addEventListener('keydown', echap);
    document.body.appendChild(fond);
    fond.querySelector('[data-non]').focus();
  });
}

lien.addEventListener('click', async () => {
  if (!(await confirmer())) return;
  // L'accueil ne doit pas lancer sa propre redirection « pas connectee » en meme temps.
  window.DAK_SORTIE = true;
  try {
    await signOut(getAuth(getApp()));
    window.location.replace('espaces.html');
  } catch (e) {
    window.DAK_SORTIE = false;
    console.error('Deconnexion impossible :', e);
  }
});
