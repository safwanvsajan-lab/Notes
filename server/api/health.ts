import type { ApiRequest, ApiResponse } from '../lib/http';

export default function handler(req: ApiRequest, res: ApiResponse): ApiResponse {
  if (req.method !== 'GET') {
    res.setHeader('Allow', 'GET');
    return res.status(405).json({ error: 'Method not allowed.' });
  }

  return res.status(200).json({
    ok: true,
    service: 'folio-notes-pairing-api',
  });
}
