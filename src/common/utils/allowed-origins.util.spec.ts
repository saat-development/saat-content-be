import { getAllowedOrigins } from './allowed-origins.util';

describe('getAllowedOrigins', () => {
  const originalFrontendUrl = process.env.FRONTEND_URL;

  afterEach(() => {
    process.env.FRONTEND_URL = originalFrontendUrl;
  });

  it('splits a comma-separated FRONTEND_URL into trimmed origins', () => {
    process.env.FRONTEND_URL = 'http://localhost:3000,http://localhost:5173';

    expect(getAllowedOrigins()).toEqual([
      'http://localhost:3000',
      'http://localhost:5173',
    ]);
  });

  it('trims surrounding whitespace around each origin', () => {
    process.env.FRONTEND_URL =
      ' http://localhost:3000 , http://localhost:5173 ';

    expect(getAllowedOrigins()).toEqual([
      'http://localhost:3000',
      'http://localhost:5173',
    ]);
  });

  it('drops empty entries caused by trailing/duplicate commas', () => {
    process.env.FRONTEND_URL = 'http://localhost:3000,,http://localhost:5173,';

    expect(getAllowedOrigins()).toEqual([
      'http://localhost:3000',
      'http://localhost:5173',
    ]);
  });

  it('defaults to http://localhost:3000 when FRONTEND_URL is unset', () => {
    delete process.env.FRONTEND_URL;

    expect(getAllowedOrigins()).toEqual(['http://localhost:3000']);
  });
});
