import type { NextConfig } from 'next';
import { securityHeaders } from './lib/security/headers';

const nextConfig: NextConfig = {
  cacheComponents: true,
  partialPrefetching: true,
  async headers() {
    return [
      {
        source: '/:path*',
        headers: securityHeaders({ npsSrc: process.env.NEXT_PUBLIC_NPS_SRC, dev: process.env.NODE_ENV !== 'production' }),
      },
    ];
  },
};

export default nextConfig;
