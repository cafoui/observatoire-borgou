// TP3 : l'observatoire des points d'eau du Borgou
// Noël Précieux C. AMOUSSOU, Master Génie Géomatique, 2026-2027
// Leaflet 1.9.4 et Leaflet.markercluster 1.5.3
console.log('Leaflet', L.version);

// --- 1. Discrétisation -----------------------------------------------------
const SEUIL = 30;                               // en dessous, le taux n'est pas fiable
const GRIS = '#c9ced4';
const CLASSES = [                               // de la plus haute à la plus basse
  { min: 75, couleur: '#1f6673', texte: '75 % et plus' },
  { min: 60, couleur: '#72b0ba', texte: '60 à moins de 75 %' },
  { min: 0,  couleur: '#d6e9ec', texte: 'moins de 60 %' }
];
const ETATS = {
  'Fonctionnel': '#2e8b57',
  'Fonctionnel, à réparer': '#e69f00',
  'Non fonctionnel': '#c0392b',
  'Abandonné': '#4b5563'
};
const nombre = new Intl.NumberFormat('fr-FR', { maximumFractionDigits: 1 });

function couleur(p) {
  if (p.nb_points < SEUIL) return GRIS;
  return CLASSES.find(c => p.taux_fonctionnel >= c.min).couleur;
}
function style(entite) {
  return { fillColor: couleur(entite.properties), fillOpacity: 0.75, color: '#ffffff', weight: 2 };
}

// --- 2. La carte et ses fonds ----------------------------------------------
const carte = L.map('carte').setView([9.75, 2.75], 8);
L.control.scale({ imperial: false }).addTo(carte);
const osm = L.tileLayer('https://tile.openstreetmap.org/{z}/{x}/{y}.png', {
  maxZoom: 19,
  attribution: '&copy; contributeurs <a href="https://www.openstreetmap.org/copyright">OpenStreetMap</a>'
}).addTo(carte);
const satellite = L.tileLayer(
  'https://server.arcgisonline.com/ArcGIS/rest/services/World_Imagery/MapServer/tile/{z}/{y}/{x}',
  { maxZoom: 18, attribution: 'Images &copy; Esri et ses fournisseurs' });
const couches = L.control.layers({ 'OpenStreetMap': osm, 'Satellite': satellite }, null,
  { position: 'topleft' }).addTo(carte);
carte.attributionControl.addAttribution('WPdx (CC BY 4.0) | geoBoundaries');

// --- 3. Le panneau d'information -------------------------------------------
const info = L.control({ position: 'topright' });
info.onAdd = function () {
  this.div = L.DomUtil.create('div', 'panneau');
  this.div.setAttribute('aria-live', 'polite');
  this.montrer();
  return this.div;
};
info.montrer = function (p) {
  this.div.textContent = p
    ? p.nom + ' : ' + p.nb_fonctionnels + ' points fonctionnels sur ' + p.nb_points
      + ' (' + nombre.format(p.taux_fonctionnel) + ' %)'
      + (p.nb_points < SEUIL ? ', effectif trop faible' : '')
    : 'Survolez ou touchez une commune';
};
info.addTo(carte);

// --- 4. La légende, construite à partir de CLASSES et de ETATS --------------
const legende = L.control({ position: 'bottomright' });
legende.onAdd = () => {
  const div = L.DomUtil.create('div', 'legende');
  L.DomEvent.disableClickPropagation(div);
  const bloc = document.createElement('details');
  bloc.open = window.innerWidth > 600;          // repliée sur téléphone
  const titre = document.createElement('summary');
  titre.textContent = 'Légende';
  bloc.append(titre);
  const sousTitre = texte => {
    const h = document.createElement('h2');
    h.textContent = texte;
    bloc.append(h);
  };
  const ligne = (fond, texte, rond) => {
    const l = document.createElement('div');
    l.className = 'ligne';
    const i = document.createElement('i');
    i.style.background = fond;
    if (rond) i.className = 'rond';
    l.append(i, texte);
    bloc.append(l);
  };
  sousTitre("Part des points d'eau fonctionnels");
  CLASSES.forEach(c => ligne(c.couleur, c.texte));
  ligne(GRIS, 'moins de ' + SEUIL + ' points relevés');
  sousTitre("Points d'eau (zoomez)");
  Object.entries(ETATS).forEach(([etat, c]) => ligne(c, etat, true));
  const source = document.createElement('p');
  source.textContent = "Source : WPdx, ministère chargé de l'Eau, relevés de nov. 2014 à fév. 2015. "
    + 'Limites : geoBoundaries (2007). « Fonctionnel, à réparer » ne compte pas comme fonctionnel.';
  bloc.append(source);
  div.append(bloc);
  return div;
};
legende.addTo(carte);

// --- 5. Outils ---------------------------------------------------------------
async function lire(url) {
  const reponse = await fetch(url);
  if (!reponse.ok) throw new Error(url + ' : erreur ' + reponse.status);
  return reponse.json();
}
function bulle(p) {                             // textContent : jamais lu comme du HTML
  const div = document.createElement('div');
  const titre = document.createElement('strong');
  titre.textContent = p.type_ouvrage + ', ' + p.arrondissement;
  const detail = document.createElement('div');
  detail.textContent = p.commune + ' | ' + p.etat;
  if (p.date_releve) {
    detail.textContent += ' (relevé du ' + p.date_releve.split('-').reverse().join('/') + ')';
  }
  div.append(titre, detail);
  return div;
}
function signaler(texte) {
  const boite = L.control({ position: 'topright' });
  boite.onAdd = () => {
    const div = L.DomUtil.create('div', 'message');
    div.setAttribute('role', 'alert');
    div.textContent = texte;
    return div;
  };
  boite.addTo(carte);
}

// --- 6. Les communes ----------------------------------------------------------
async function afficherCommunes() {
  // Le contour orange est une couche à part, posée au-dessus. Déplacer la commune
  // elle-même (bringToFront) pendant le survol fait perdre des « mouseout ».
  carte.createPane('contour').style.zIndex = 440;
  const contour = L.geoJSON(null, {
    pane: 'contour', interactive: false,
    style: { color: '#e07a2e', weight: 4, fill: false }
  }).addTo(carte);
  const communes = L.geoJSON(await lire('data/communes_borgou_indicateurs.geojson'), {
    style,
    onEachFeature: (entite, couche) => couche.on({
      mouseover: () => {
        contour.clearLayers().addData(entite);
        info.montrer(entite.properties);
      },
      mouseout: () => { contour.clearLayers(); info.montrer(); },
      click: () => {
        info.montrer(entite.properties);
        carte.fitBounds(couche.getBounds());
      }
    })
  }).addTo(carte);
  couches.addOverlay(communes, 'Taux par commune');
  carte.fitBounds(communes.getBounds());
}

// --- 7. Les points : groupes, filtre et compteur ------------------------------
async function afficherPoints() {
  const donnees = await lire('data/points_eau_borgou.geojson');
  // Les points sont dessinés au-dessus des communes, même après bringToFront
  carte.createPane('points').style.zIndex = 450;
  const grappes = L.markerClusterGroup({
    clusterPane: 'markerPane',
    showCoverageOnHover: false,
    iconCreateFunction: g => {
      const n = g.getChildCount(), t = n < 10 ? 28 : n < 100 ? 34 : 42;
      return L.divIcon({ html: String(n), className: 'grappe', iconSize: [t, t] });
    }
  }).addTo(carte);
  couches.addOverlay(grappes, "Points d'eau");

  const filtre = document.getElementById('filtre');
  for (const etat of Object.keys(ETATS)) filtre.add(new Option(etat, etat));

  function actualiser() {                       // donnees n'est jamais modifié
    const points = L.geoJSON(donnees, {
      filter: e => !filtre.value || e.properties.etat === filtre.value,
      pointToLayer: (e, latlng) => L.circleMarker(latlng, {
        pane: 'points', radius: 6, weight: 1.5, color: '#ffffff', fillOpacity: 0.95,
        fillColor: ETATS[e.properties.etat]
      }),
      onEachFeature: (e, couche) => couche.bindPopup(() => bulle(e.properties))
    });
    grappes.clearLayers();
    grappes.addLayers(points.getLayers());
    document.getElementById('compteur').textContent =
      nombre.format(points.getLayers().length) + " points d'eau";
  }
  filtre.addEventListener('change', actualiser);
  actualiser();
}

async function demarrer() {
  for (const etape of [afficherCommunes, afficherPoints]) {
    try {
      await etape();
    } catch (erreur) {
      console.error(erreur);
      signaler('Données non chargées. ' + erreur.message);
    }
  }
}
demarrer();
