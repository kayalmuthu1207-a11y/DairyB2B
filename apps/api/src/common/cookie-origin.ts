import type { Request, Response, NextFunction } from 'express';

export function enforceCookieOrigin(origin: string) {
  return (req: Request, res: Response, next: NextFunction) => {
    const hasRefreshCookie = (req.headers.cookie ?? '').split(';').some((part) => part.trim().startsWith('dairylink_refresh='));
    if (hasRefreshCookie && !['GET', 'HEAD', 'OPTIONS'].includes(req.method) && req.headers.origin !== origin) {
      res.status(403).json({ statusCode: 403, code: 'invalid_origin', message: 'Request origin is not allowed.' });
      return;
    }
    next();
  };
}
