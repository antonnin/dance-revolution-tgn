import {
    addDoc,
    auth,
    collection,
    db,
    deleteDoc,
    doc,
    firebaseConfigured,
    firebaseInitializationError,
    getDoc,
    onAuthStateChanged,
    onSnapshot,
    query,
    runTransaction,
    serverTimestamp,
    signInWithEmailAndPassword,
    signOut,
    updateDoc,
    where,
} from './firebase-client.js';

const t = (value) => window.siteI18n?.translate(value) || value;
const dateLocale = () => window.siteI18n?.locale || 'ca';
const errorMessage = (error) => t(error.message);
const tabButtons = [...document.querySelectorAll('[role="tab"]')];
const tabPanels = [...document.querySelectorAll('.tab-panel')];
const mobileNavToggle = document.querySelector('.mobile-nav-toggle');
const mainNav = document.querySelector('#main-nav');
const landingVideo = document.querySelector('#landing-video');
const videoSoundToggle = document.querySelector('#video-sound-toggle');
const reducedMotionPreference = window.matchMedia('(prefers-reduced-motion: reduce)');
const tabIds = tabPanels.map((panel) => panel.id);
const pathSegments = window.location.pathname.split('/').filter(Boolean);
const currentPathSegment = pathSegments[pathSegments.length - 1] || '';
const pageBasePath = window.location.pathname.endsWith('/')
    ? window.location.pathname
    : `${window.location.pathname.slice(0, window.location.pathname.lastIndexOf('/') + 1)}`;
const stages = ['Infantil', 'Primària', 'ESO', 'Altres'];
const outcomes = ['Molt bé', 'Bé', 'Regular', 'Ens ha costat'];
const recommendationOptions = [
    'Fer una prova tècnica abans de començar',
    'Començar amb una cançó o nivell fàcil',
    'Projectar la pantalla ben gran i visible',
    'Organitzar torns i grups petits',
    'Adaptar els passos a les necessitats del grup',
    'Fer una demostració abans de jugar',
];
const songs = [
    'Shut Up and Dance',
    'Happy',
    'Only Human',
    "Don't Start Now",
    "CAN'T STOP THE FEELING!",
    'Blinding Lights',
    'My Way',
    'Sucker',
];

let communityResponses = [];
let adminResponses = [];
let communityReady = false;
let adminResponsesReady = false;
let adminUser = null;
let stopCommunityListener = null;
let stopAdminListener = null;
let previousTabId = 'motivacio';

function updateVideoSoundToggle() {
    const isMuted = landingVideo.muted;
    videoSoundToggle.setAttribute('aria-pressed', String(!isMuted));
    videoSoundToggle.setAttribute('aria-label', t(isMuted ? 'Activa el so del vídeo' : 'Silencia el so del vídeo'));
    videoSoundToggle.textContent = t(isMuted ? 'Activa el so' : 'Silencia el so');
}

function playLandingVideo() {
    if (!landingVideo || reducedMotionPreference.matches) return;

    landingVideo.play().catch((error) => {
        console.error('No s’ha pogut reproduir el vídeo de fons de la portada.', error);
    });
}

if (landingVideo && videoSoundToggle) {
    if (reducedMotionPreference.matches) {
        landingVideo.pause();
    } else {
        playLandingVideo();
    }

    document.addEventListener('visibilitychange', () => {
        if (document.visibilityState === 'visible'
            && document.querySelector('#motivacio')?.classList.contains('is-active')) {
            playLandingVideo();
        }
    });

    reducedMotionPreference.addEventListener('change', ({ matches }) => {
        if (matches) landingVideo.pause();
        else if (document.querySelector('#motivacio')?.classList.contains('is-active')) playLandingVideo();
    });
    landingVideo.addEventListener('error', () => {
        console.error('No s’ha pogut carregar el vídeo de fons de la portada.', landingVideo.error);
    });
    videoSoundToggle.addEventListener('click', () => {
        landingVideo.muted = !landingVideo.muted;
        updateVideoSoundToggle();
        if (!landingVideo.paused || reducedMotionPreference.matches) return;

        landingVideo.play().catch((error) => {
            console.error('No s’ha pogut reproduir el vídeo de fons de la portada.', error);
            landingVideo.muted = true;
            updateVideoSoundToggle();
        });
    });
    window.addEventListener('site-language-change', updateVideoSoundToggle);
}

function setMobileNavOpen(isOpen) {
    mobileNavToggle.setAttribute('aria-expanded', String(isOpen));
    mainNav.classList.toggle('is-open', isOpen);
}

mobileNavToggle.addEventListener('click', () => {
    setMobileNavOpen(mobileNavToggle.getAttribute('aria-expanded') !== 'true');
});

document.querySelector('.site-header').addEventListener('keydown', (event) => {
    if (
        event.key !== 'Escape'
        || mobileNavToggle.getAttribute('aria-expanded') !== 'true'
        || !window.matchMedia('(max-width: 720px)').matches
    ) return;

    setMobileNavOpen(false);
    mobileNavToggle.focus();
});

function openTab(tabId, updateHistory = true) {
    const activeButton = tabButtons.find((button) => button.getAttribute('aria-controls') === tabId);
    const activePanel = document.getElementById(tabId);

    if (!activeButton || !activePanel) {
        console.error(`No s'ha trobat la pestanya "${tabId}".`);
        return;
    }

    if (tabId === 'motivacio') playLandingVideo();
    else landingVideo?.pause();

    const currentPanel = tabPanels.find((panel) => panel.classList.contains('is-active'));
    if (tabId === 'gestio' && currentPanel && currentPanel.id !== 'gestio') {
        previousTabId = currentPanel.id;
    }

    const loginDialog = document.querySelector('#admin-login-dialog');
    if (tabId !== 'gestio' && loginDialog.open) loginDialog.close();

    tabButtons.forEach((button) => {
        const isActive = button === activeButton;
        button.classList.toggle('is-active', isActive);
        button.setAttribute('aria-selected', String(isActive));
        button.tabIndex = isActive ? 0 : -1;
    });

    tabPanels.forEach((panel) => {
        const isActive = panel === activePanel;
        panel.classList.toggle('is-active', isActive);
        panel.hidden = !isActive;
    });

    if (updateHistory && window.location.pathname !== `${pageBasePath}${tabId}`) {
        const languageQuery = window.siteI18n?.language === 'es' ? '?lang=es' : '';
        window.history.replaceState(null, '', `${pageBasePath}${tabId}${languageQuery}`);
    }

    if (tabId === 'comunitat') loadCommunity();
    if (tabId === 'gestio') {
        updateAdminVisibility();
        if (adminUser) loadAdminResponses();
    }
}

tabButtons.forEach((button, index) => {
    button.addEventListener('click', (event) => {
        event.preventDefault();
        openTab(button.getAttribute('aria-controls'));
        if (window.matchMedia('(max-width: 720px)').matches) {
            setMobileNavOpen(false);
            mobileNavToggle.focus();
        }
    });
    button.addEventListener('keydown', (event) => {
        let nextIndex;
        if (event.key === 'ArrowRight') nextIndex = (index + 1) % tabButtons.length;
        else if (event.key === 'ArrowLeft') nextIndex = (index - 1 + tabButtons.length) % tabButtons.length;
        else if (event.key === 'Home') nextIndex = 0;
        else if (event.key === 'End') nextIndex = tabButtons.length - 1;
        else return;

        event.preventDefault();
        tabButtons[nextIndex].focus();
        openTab(tabButtons[nextIndex].getAttribute('aria-controls'));
    });
});

document.querySelectorAll('[data-open-tab]').forEach((button) => {
    button.addEventListener('click', (event) => {
        event.preventDefault();
        const tabId = button.getAttribute('data-open-tab');
        openTab(tabId);
        if (window.matchMedia('(max-width: 720px)').matches) {
            setMobileNavOpen(false);
            document.getElementById(tabId).focus();
        } else {
            document.getElementById(`nav-${tabId}`).focus();
        }
    });
});

document.querySelector('#admin-return')?.addEventListener('click', () => {
    openTab(previousTabId);
    const focusTarget = window.matchMedia('(max-width: 720px)').matches
        ? document.getElementById(previousTabId)
        : document.getElementById(`nav-${previousTabId}`);
    focusTarget.focus();
});

function validResponse(response) {
    return response
        && typeof response.id === 'string'
        && /^[\w-]{1,60}$/.test(response.id)
        && (response.centerName === undefined
            || (typeof response.centerName === 'string'
                && response.centerName.trim().length > 0
                && response.centerName.length <= 120))
        && stages.includes(response.stage)
        && outcomes.includes(response.outcome)
        && Array.isArray(response.recommendations)
        && response.recommendations.length > 0
        && response.recommendations.length <= recommendationOptions.length
        && response.recommendations.every((item) => recommendationOptions.includes(item))
        && new Set(response.recommendations).size === response.recommendations.length
        && songs.includes(response.song)
        && typeof response.openAnswer === 'string'
        && response.openAnswer.length <= 1000
        && (response.status === undefined || ['pending', 'approved'].includes(response.status))
        && typeof response.createdAt === 'string'
        && !Number.isNaN(Date.parse(response.createdAt));
}

function responseFromDocument(document) {
    const data = document.data({ serverTimestamps: 'estimate' });
    const createdAt = typeof data.createdAt?.toDate === 'function'
        ? data.createdAt.toDate().toISOString()
        : '';
    return { id: document.id, ...data, createdAt };
}

function ensureFirebaseConfigured() {
    if (!firebaseConfigured) {
        throw new Error('Firebase encara no està configurat. Consulta les instruccions del README.');
    }
    if (!db || !auth) {
        throw new Error(`No s'ha pogut inicialitzar Firebase: ${firebaseInitializationError || 'revisa la configuració web del projecte.'}`);
    }
}

async function recordVisit() {
    const counter = document.querySelector('#visit-counter-count');
    let visitCount = null;
    let visitError = false;
    const renderCount = () => {
        if (visitError) {
            counter.textContent = t('No disponible');
        } else if (visitCount !== null) {
            counter.textContent = new Intl.NumberFormat(dateLocale()).format(visitCount);
        }
    };

    window.addEventListener('site-language-change', renderCount);

    try {
        ensureFirebaseConfigured();
        const counterReference = doc(db, 'siteStats', 'visits');
        visitCount = await runTransaction(db, async (transaction) => {
            const snapshot = await transaction.get(counterReference);
            const currentCount = snapshot.exists() ? snapshot.data().count : 0;
            if (!Number.isSafeInteger(currentCount) || currentCount < 0) {
                throw new Error('El comptador de visites conté un valor no vàlid.');
            }

            const nextCount = currentCount + 1;
            transaction.set(counterReference, { count: nextCount });
            return nextCount;
        });
        renderCount();
    } catch (error) {
        console.error("No s'ha pogut registrar la visita.", error);
        visitError = true;
        renderCount();
    }
}

function appendCountGroup(parent, title, counts, total) {
    const section = document.createElement('section');
    section.className = 'stat-group';
    const heading = document.createElement('h3');
    heading.textContent = t(title);
    section.append(heading);

    const list = document.createElement('ul');
    list.className = 'stat-list';
    const entries = Object.entries(counts).sort((left, right) => right[1] - left[1]);
    for (const [label, count] of entries) {
        const item = document.createElement('li');
        item.className = 'stat-item';
        const row = document.createElement('div');
        row.className = 'stat-label';
        const name = document.createElement('span');
        name.textContent = t(label);
        const value = document.createElement('strong');
        value.textContent = String(count);
        row.append(name, value);

        const track = document.createElement('span');
        track.className = 'stat-track';
        const bar = document.createElement('span');
        bar.className = 'stat-bar';
        bar.style.width = `${Math.min(100, (count / total) * 100)}%`;
        track.append(bar);
        item.append(row, track);
        list.append(item);
    }
    section.append(list);
    parent.append(section);
}

function contributionCountText(pending, approved) {
    const pendingText = pending === 1
        ? t('1 aportació pendent de validar')
        : t('{count} aportacions pendents de validar').replace('{count}', String(pending));
    const approvedText = approved === 1
        ? t('1 aportació validada')
        : t('{count} aportacions validades').replace('{count}', String(approved));
    return `${pendingText} · ${approvedText}.`;
}

function renderCommunity(responses) {
    const statsContainer = document.querySelector('#community-stats');
    const wall = document.querySelector('#community-wall');
    const status = document.querySelector('#community-results-status');
    const stats = { stages: {}, outcomes: {}, recommendations: {}, songs: {} };

    statsContainer.replaceChildren();
    wall.replaceChildren();
    status.textContent = responses.length === 1
        ? t('1 experiència validada i publicada per la comunitat.')
        : t('{count} experiències validades i publicades per la comunitat.')
            .replace('{count}', String(responses.length));

    for (const response of responses) {
        stats.stages[response.stage] = (stats.stages[response.stage] || 0) + 1;
        stats.outcomes[response.outcome] = (stats.outcomes[response.outcome] || 0) + 1;
        stats.songs[response.song] = (stats.songs[response.song] || 0) + 1;
        for (const recommendation of response.recommendations) {
            stats.recommendations[recommendation] = (stats.recommendations[recommendation] || 0) + 1;
        }
    }

    if (responses.length) {
        appendCountGroup(statsContainer, 'Com ha anat?', stats.outcomes, responses.length);
        appendCountGroup(statsContainer, 'Recomanacions', stats.recommendations, responses.length);
        appendCountGroup(statsContainer, 'Cançons preferides', stats.songs, responses.length);
        appendCountGroup(statsContainer, 'Etapes educatives', stats.stages, responses.length);
    } else {
        const empty = document.createElement('p');
        empty.className = 'empty-community';
        empty.textContent = t('Encara no hi ha respostes. Sigues el primer centre a compartir la seva experiència.');
        statsContainer.append(empty);
    }

    const openResponses = responses.filter((response) => response.openAnswer.trim());
    if (!openResponses.length) {
        const empty = document.createElement('p');
        empty.className = 'empty-community';
        empty.textContent = t('Les propostes obertes apareixeran aquí quan les comparteixin els centres.');
        wall.append(empty);
        return;
    }

    for (const response of openResponses) {
        const card = document.createElement('article');
        card.className = 'wall-card';
        const metadata = document.createElement('p');
        metadata.className = 'wall-meta';
        metadata.textContent = `${response.centerName || t('Centre educatiu no indicat')} · ${new Intl.DateTimeFormat(dateLocale()).format(new Date(response.createdAt))}`;
        const answer = document.createElement('p');
        answer.className = 'wall-answer';
        answer.textContent = response.openAnswer;
        card.append(metadata, answer);
        wall.append(card);
    }
}

async function loadCommunity() {
    const status = document.querySelector('#community-results-status');
    try {
        ensureFirebaseConfigured();
        if (stopCommunityListener) return;

        status.textContent = t('Carregant les respostes...');
        const responsesQuery = query(
            collection(db, 'communityResponses'),
            where('status', '==', 'approved'),
        );
        stopCommunityListener = onSnapshot(responsesQuery, (snapshot) => {
            try {
                const responses = snapshot.docs.map(responseFromDocument);
                if (responses.some((response) => !validResponse(response))) {
                    throw new Error('La base de dades conté una aportació amb dades no vàlides.');
                }
                responses.sort((left, right) => Date.parse(right.createdAt) - Date.parse(left.createdAt));
                communityResponses = responses;
                communityReady = true;
                renderCommunity(communityResponses);
                if (adminUser) {
                    document.querySelector('#admin-status').textContent = contributionCountText(
                        adminResponses.filter((response) => response.status === 'pending' || !response.status).length,
                        adminResponses.filter((response) => response.status === 'approved').length,
                    );
                }
            } catch (error) {
                status.textContent = t("No s'han pogut mostrar els resultats: {error}").replace('{error}', errorMessage(error));
            }
        }, (error) => {
            stopCommunityListener = null;
            status.textContent = t("No s'han pogut carregar els resultats de Firebase: {error}").replace('{error}', errorMessage(error));
            if (adminUser) {
                document.querySelector('#admin-status').textContent =
                    t("No s'han pogut carregar les aportacions: {error}").replace('{error}', errorMessage(error));
            }
        });
    } catch (error) {
        status.textContent = t("No s'han pogut carregar els resultats: {error}").replace('{error}', errorMessage(error));
    }
}

function updateAdminVisibility() {
    const unlocked = Boolean(adminUser);
    document.querySelector('#admin-workspace').hidden = !unlocked;
    if (!unlocked) {
        adminResponses = [];
        document.querySelector('#admin-pending').replaceChildren();
        document.querySelector('#admin-approved').replaceChildren();
        if (stopAdminListener) {
            stopAdminListener();
            stopAdminListener = null;
        }
    }
    const loginDialog = document.querySelector('#admin-login-dialog');
    const adminTabActive = document.querySelector('#gestio').classList.contains('is-active');
    if (unlocked && loginDialog.open) loginDialog.close();
    if (!unlocked && adminTabActive && !loginDialog.open) loginDialog.showModal();
}

function renderAdminResponses() {
    const pendingContainer = document.querySelector('#admin-pending');
    const approvedContainer = document.querySelector('#admin-approved');
    pendingContainer.replaceChildren();
    approvedContainer.replaceChildren();
    const pendingResponses = adminResponses.filter((response) => response.status !== 'approved');
    const approvedResponses = adminResponses.filter((response) => response.status === 'approved');
    for (const [container, responses, emptyMessage] of [
        [pendingContainer, pendingResponses, 'No hi ha aportacions pendents de validar.'],
        [approvedContainer, approvedResponses, 'Encara no hi ha aportacions validades.'],
    ]) {
        if (!responses.length) {
            const empty = document.createElement('p');
            empty.className = 'empty-community';
            empty.textContent = t(emptyMessage);
            container.append(empty);
        }
        responses.forEach((response) => {
            const card = document.createElement('article');
            card.className = `admin-response-card${response.status === 'approved' ? '' : ' is-pending'}`;
            const heading = document.createElement('h3');
            heading.textContent = `${response.centerName || t('Centre educatiu no indicat')} · ${t(response.stage)} · ${new Intl.DateTimeFormat(dateLocale()).format(new Date(response.createdAt))}`;
            const details = document.createElement('p');
            details.className = 'admin-response-summary';
            details.textContent = `${t(response.outcome)} · ${response.song} · ${response.recommendations.map(t).join(', ')}`;
            const answer = document.createElement('p');
            answer.className = 'admin-response-answer';
            answer.textContent = response.openAnswer || t('Sense resposta oberta.');
            const actions = document.createElement('div');
            actions.className = 'admin-response-actions';
            if (response.status !== 'approved') {
                const approve = document.createElement('button');
                approve.className = 'button button-outline admin-approve';
                approve.type = 'button';
                approve.textContent = t('Valida i publica');
                approve.addEventListener('click', () => approveContribution(response, approve));
                actions.append(approve);
                const discard = document.createElement('button');
                discard.className = 'button button-outline admin-discard';
                discard.type = 'button';
                discard.textContent = t('Descarta comentari');
                discard.addEventListener('click', () => deleteContribution(response, discard, true));
                actions.append(discard);
            } else {
                const remove = document.createElement('button');
                remove.className = 'button button-outline admin-delete';
                remove.type = 'button';
                remove.textContent = t('Esborra aquesta aportació');
                remove.addEventListener('click', () => deleteContribution(response, remove));
                actions.append(remove);
            }
            card.append(heading, details, answer, actions);
            container.append(card);
        });
    }
}

window.addEventListener('site-language-change', ({ detail }) => {
    for (const selector of [
        '#experience-feedback',
        '#community-results-status',
        '#admin-status',
        '#admin-login-status',
    ]) {
        const element = document.querySelector(selector);
        if (element?.textContent) {
            element.textContent = window.siteI18n.translateFrom(element.textContent, detail.previousLanguage);
        }
    }

    if (communityReady) renderCommunity(communityResponses);
    if (adminResponsesReady) renderAdminResponses();
});

async function loadAdminResponses() {
    const status = document.querySelector('#admin-status');
    status.textContent = t('Carregant les aportacions de Firebase...');
    try {
        ensureFirebaseConfigured();
        if (stopAdminListener) return;
        stopAdminListener = onSnapshot(collection(db, 'communityResponses'), (snapshot) => {
            try {
                adminResponses = snapshot.docs.map(responseFromDocument);
                if (adminResponses.some((response) => !validResponse(response))) {
                    throw new Error('La base de dades conté una aportació amb dades no vàlides.');
                }
                adminResponses.sort((left, right) => Date.parse(right.createdAt) - Date.parse(left.createdAt));
                adminResponsesReady = true;
                const pendingCount = adminResponses.filter((response) => response.status !== 'approved').length;
                const approvedCount = adminResponses.length - pendingCount;
                status.textContent = contributionCountText(pendingCount, approvedCount);
                renderAdminResponses();
            } catch (error) {
                status.textContent = t("No s'han pogut mostrar les aportacions: {error}").replace('{error}', errorMessage(error));
            }
        }, (error) => {
            stopAdminListener = null;
            status.textContent = t("No s'han pogut carregar les aportacions: {error}").replace('{error}', errorMessage(error));
        });
    } catch (error) {
        status.textContent = t("No s'han pogut carregar les aportacions: {error}").replace('{error}', errorMessage(error));
    }
}

async function approveContribution(response, button) {
    const status = document.querySelector('#admin-status');
    button.disabled = true;
    status.textContent = t('Validant l’aportació...');
    try {
        ensureFirebaseConfigured();
        if (!adminUser) throw new Error('Cal iniciar sessió amb un compte administrador.');
        await updateDoc(doc(db, 'communityResponses', response.id), {
            status: 'approved',
            approvedAt: serverTimestamp(),
            ...(!response.centerName ? { centerName: 'Centre educatiu no indicat' } : {}),
        });
        status.textContent = t('Aportació validada i publicada.');
    } catch (error) {
        status.textContent = t("No s'ha pogut validar l'aportació: {error}").replace('{error}', errorMessage(error));
        button.disabled = false;
    }
}

async function deleteContribution(response, button, isPending = false) {
    const confirmation = isPending
        ? t('Vols descartar definitivament aquesta aportació pendent? No es publicarà al mural ni a les estadístiques.')
        : t('Vols esborrar definitivament aquesta aportació publicada de Firebase?');
    if (!window.confirm(confirmation)) return;
    const status = document.querySelector('#admin-status');
    button.disabled = true;
    status.textContent = isPending ? t('Descartant l’aportació pendent...') : t('Esborrant l’aportació publicada...');

    try {
        ensureFirebaseConfigured();
        if (!adminUser) throw new Error('Cal iniciar sessió amb un compte administrador.');
        await deleteDoc(doc(db, 'communityResponses', response.id));
        communityResponses = communityResponses.filter((item) => item.id !== response.id);
        adminResponses = adminResponses.filter((item) => item.id !== response.id);
        status.textContent = isPending
            ? t('Aportació pendent descartada; no s’ha publicat.')
            : t('Aportació publicada esborrada de Firebase.');
        renderCommunity(communityResponses);
        renderAdminResponses();
    } catch (error) {
        status.textContent = t("No s'ha pogut esborrar l'aportació: {error}").replace('{error}', errorMessage(error));
        button.disabled = false;
    }
}

const experienceForm = document.querySelector('#experience-form');
experienceForm?.addEventListener('submit', async (event) => {
    event.preventDefault();
    const feedback = document.querySelector('#experience-feedback');
    if (!experienceForm.checkValidity()) {
        experienceForm.reportValidity();
        return;
    }

    const formData = new FormData(experienceForm);
    const selectedRecommendations = formData.getAll('recommendations').map(String);
    if (!selectedRecommendations.length) {
        feedback.textContent = t('Tria almenys una recomanació abans de publicar l’experiència.');
        return;
    }
    const response = {
        centerName: String(formData.get('centerName') || '').trim(),
        stage: String(formData.get('stage')),
        outcome: String(formData.get('outcome')),
        recommendations: selectedRecommendations,
        song: String(formData.get('song')),
        openAnswer: String(formData.get('story') || '').trim(),
    };
    if (!response.centerName
        || response.centerName.length > 120
        || !stages.includes(response.stage)
        || !outcomes.includes(response.outcome)
        || !songs.includes(response.song)
        || !response.recommendations.length
        || response.recommendations.some((item) => !recommendationOptions.includes(item))
        || response.openAnswer.length > 1000) {
        feedback.textContent = t('Les respostes no són vàlides. Revisa el formulari i torna-ho a provar.');
        return;
    }

    const submitButton = experienceForm.querySelector('button[type="submit"]');
    submitButton.disabled = true;
    feedback.textContent = t('Enviant la resposta per validar...');
    try {
        ensureFirebaseConfigured();
        await addDoc(collection(db, 'communityResponses'), {
            ...response,
            status: 'pending',
            createdAt: serverTimestamp(),
        });
        experienceForm.reset();
        document.querySelector('#experience-stage').value = 'Primària';
        feedback.textContent = t('Gràcies! L’equip revisarà la teva resposta abans de publicar-la.');
    } catch (error) {
        feedback.textContent = t('No s’ha pogut publicar l’experiència: {error}').replace('{error}', errorMessage(error));
    } finally {
        submitButton.disabled = false;
    }
});

document.querySelector('#admin-login-form')?.addEventListener('submit', async (event) => {
    event.preventDefault();
    const form = event.currentTarget;
    const formData = new FormData(form);
    const email = String(formData.get('email') || '').trim();
    const password = String(formData.get('password') || '');
    const status = document.querySelector('#admin-login-status');
    status.textContent = t('Iniciant sessió a Firebase...');
    form.reset();
    const button = form.querySelector('button[type="submit"]');
    button.disabled = true;
    try {
        ensureFirebaseConfigured();
        await signInWithEmailAndPassword(auth, email, password);
    } catch (error) {
        status.textContent = t('No s’ha pogut iniciar la sessió: {error}').replace('{error}', errorMessage(error));
    } finally {
        button.disabled = false;
    }
});

document.querySelector('#admin-login-dialog')?.addEventListener('cancel', (event) => {
    event.preventDefault();
});

document.querySelector('#admin-lock')?.addEventListener('click', async () => {
    try {
        await signOut(auth);
        document.querySelector('#admin-login-status').textContent = t('Sessió tancada.');
    } catch (error) {
        document.querySelector('#admin-status').textContent =
            t("No s'ha pogut tancar la sessió: {error}").replace('{error}', errorMessage(error));
    }
});

if (auth) {
    onAuthStateChanged(auth, async (user) => {
        if (!user) {
            adminUser = null;
            updateAdminVisibility();
            return;
        }

        const status = document.querySelector('#admin-login-status');
        status.textContent = t('Comprovant els permisos d’administració...');
        try {
            const adminDocument = await getDoc(doc(db, 'admins', user.uid));
            if (!adminDocument.exists() || adminDocument.data().enabled !== true) {
                adminUser = null;
                updateAdminVisibility();
                await signOut(auth);
                status.textContent = t('Aquest compte no té permisos per gestionar les aportacions.');
                return;
            }

            adminUser = user;
            updateAdminVisibility();
            await loadAdminResponses();
        } catch (error) {
            adminUser = null;
            updateAdminVisibility();
            status.textContent = t("No s'han pogut comprovar els permisos: {error}").replace('{error}', errorMessage(error));
        }
    }, (error) => {
        document.querySelector('#admin-login-status').textContent =
            t("No s'ha pogut comprovar la sessió de Firebase: {error}").replace('{error}', errorMessage(error));
    });
} else {
    document.querySelector('#admin-login-status').textContent = firebaseConfigured
        ? t("No s'ha pogut inicialitzar Firebase: {error}")
            .replace('{error}', errorMessage(new Error(firebaseInitializationError || 'revisa la configuració web del projecte.')))
        : t('Configura Firebase per habilitar l’accés d’administració.');
}

const requestedTab = new URLSearchParams(window.location.search).get('tab');
const legacyHashTab = window.location.hash.slice(1);
const routeTab = tabIds.includes(currentPathSegment) ? currentPathSegment : '';
const initialTab = [requestedTab, routeTab, legacyHashTab].find((tabId) => tabIds.includes(tabId)) || 'motivacio';
updateAdminVisibility();
openTab(initialTab, false);
recordVisit();
if (requestedTab || routeTab || legacyHashTab) {
    const languageQuery = window.siteI18n?.language === 'es' ? '?lang=es' : '';
    window.history.replaceState(null, '', `${pageBasePath}${initialTab}${languageQuery}`);
}
