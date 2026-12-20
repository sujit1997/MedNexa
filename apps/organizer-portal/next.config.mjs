/** @type {import('next').NextConfig} */
const nextConfig = {
  transpilePackages: ['@mednexa/shared'],
  async rewrites() {
    const apiOrigin = process.env.INTERNAL_API_URL || 'http://127.0.0.1:4000';
    return [{ source: '/api/v1/:path*', destination: `${apiOrigin}/api/v1/:path*` }];
  },
};

export default nextConfig;
