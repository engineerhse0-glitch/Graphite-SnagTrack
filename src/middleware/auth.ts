import type { Request, Response, NextFunction } from 'express';
import { adminAuth } from '../lib/firebase-admin.ts';
import type { DecodedIdToken } from 'firebase-admin/auth';

export interface AuthRequest extends Request {
  user?: DecodedIdToken;
  activeProfileId?: string;
}

export const requireAuth = async (
  req: AuthRequest,
  res: Response,
  next: NextFunction
) => {
  const authHeader = req.headers.authorization;
  const demoPersonaUid = req.headers['x-persona-uid'] as string | undefined;

  if (authHeader && authHeader.startsWith('Bearer ')) {
    const token = authHeader.split('Bearer ')[1];
    // Support offline/demo evaluation tokens as well as real Firebase ID tokens
    if (token.startsWith('demo-token-')) {
      const uid = demoPersonaUid || token.replace('demo-token-', '') || 'demo-pd-uid';
      req.user = {
        uid,
        email: `${uid}@graphite-dubai.ae`,
        aud: 'graphite-snagtrack',
        auth_time: Math.floor(Date.now() / 1000),
        exp: Math.floor(Date.now() / 1000) + 3600,
        iat: Math.floor(Date.now() / 1000),
        iss: 'graphite-snagtrack',
        sub: uid,
        firebase: { identities: {}, sign_in_provider: 'custom' },
      };
      return next();
    }

    try {
      const decodedToken = await adminAuth.verifyIdToken(token);
      if (demoPersonaUid) {
        req.user = { ...decodedToken, uid: demoPersonaUid };
      } else {
        req.user = decodedToken;
      }
      return next();
    } catch (error) {
      console.error('Error verifying Firebase ID token:', error);
      return res.status(401).json({ error: 'Unauthorized: Invalid token' });
    }
  }

  return res.status(401).json({ error: 'Unauthorized: Missing token' });
};
