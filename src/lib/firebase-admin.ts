import firebaseConfig from '../../firebase-applet-config.json';

function resolveFirebaseProjectId(): string {
  return process.env.FIREBASE_PROJECT_ID || firebaseConfig.projectId;
}

export const adminAuth = {
  verifyIdToken: async (token: string) => {
    const { initializeApp, getApps } = await import('firebase-admin/app');
    const { getAuth } = await import('firebase-admin/auth');
    if (!getApps().length) {
      initializeApp({ projectId: resolveFirebaseProjectId() });
    }
    return getAuth().verifyIdToken(token);
  },
};
