import { InstagramProvider } from '@gitroom/nestjs-libraries/integrations/social/instagram.provider';

const callback = 'http://localhost:4200/integrations/social/instagram';
const params = { code: 'code+&', codeVerifier: '', refresh: '42' };
const scopes = ['instagram_basic', 'instagram_content_publish'];
const account = {
  id: '42',
  username: 'sample',
  name: 'Sample',
  profile_picture_url: 'photo',
};
const token = { access_token: 'system' };
const debug = {
  user_id: '77',
  app_id: '11',
  is_valid: true,
  expires_at: 0,
  scopes,
};
const provider = new InstagramProvider();
const graph = jest.fn();
const url = (i: number) => new URL(graph.mock.calls[i][0]);
function reply(...values: unknown[]) {
  for (const value of values) graph.mockResolvedValueOnce(Response.json(value));
}

beforeEach(() => {
  jest.replaceProperty(process, 'env', {
    ...process.env,
    FRONTEND_URL: 'http://localhost:4200',
    FACEBOOK_APP_ID: '11',
    FACEBOOK_APP_SECRET: 'test-only',
    INSTAGRAM_CONFIG_ID: '22',
    INSTAGRAM_FALLBACK_ACCOUNT_IDS: '',
  });
  graph.mockReset();
  jest.spyOn(global, 'fetch').mockImplementation(graph);
});
afterEach(() => {
  jest.restoreAllMocks();
});

it('reports empty discovery in the OAuth callback before saving a pending channel', async () => {
  reply(token, { data: debug }, { data: [] });
  await expect(
    provider.authenticate({ ...params, refresh: '' })
  ).rejects.toMatchObject({
    message: expect.stringContaining('INSTAGRAM_FALLBACK_ACCOUNT_IDS'),
  });
});

it('uses the business configuration without legacy scopes', async () => {
  const auth = await provider.generateAuthUrl();
  const dialog = new URL(auth.url);
  expect(dialog.hostname).toBe('www.facebook.com');
  expect(Object.fromEntries(dialog.searchParams)).toEqual({
    client_id: '11',
    config_id: '22',
    redirect_uri: callback,
    response_type: 'code',
    state: auth.state,
  });
});

it.each([0, 3600])(
  'exchanges once and reads a lifetime of %i seconds',
  async (seconds) => {
    jest.spyOn(Date, 'now').mockReturnValue(1700000000000);
    reply(token, {
      data: { ...debug, expires_at: seconds && 1700000000 + seconds },
    });
    expect(await provider.authenticate(params)).toMatchObject({
      id: '77',
      accessToken: 'system',
      refreshToken: 'system',
      scopes,
      expiresIn: seconds,
    });
    expect(graph).toHaveBeenCalledTimes(2);
    expect(url(0).pathname).toMatch(/\/oauth\/access_token$/);
    expect(Object.fromEntries(url(0).searchParams)).toEqual({
      client_id: '11',
      client_secret: 'test-only',
      redirect_uri: callback,
      code: params.code,
    });
    expect(url(1).pathname).toMatch(/\/debug_token$/);
    expect(url(1).searchParams.get('input_token')).toBe('system');
  }
);

it('rejects missing credentials before contacting Meta', async () => {
  delete process.env.FACEBOOK_APP_SECRET;
  await expect(provider.generateAuthUrl()).rejects.toMatchObject({
    message: expect.stringContaining('FACEBOOK_APP_SECRET'),
  });
  expect(graph).not.toHaveBeenCalled();
});

it('reports failed exchange without echoing the response', async () => {
  reply({ error: { message: 'sensitive' } });
  await expect(provider.authenticate(params)).rejects.toMatchObject({
    message:
      'Meta did not return an Instagram access token. Check the app credentials and redirect URI.',
  });
});

it('reports missing publishing permission', async () => {
  reply(token, { data: { ...debug, scopes: ['instagram_basic'] } });
  await expect(provider.authenticate(params)).rejects.toMatchObject({
    message: expect.stringContaining('instagram_content_publish'),
  });
});

it('uses only the cursor on the Graph host and returns selector items', async () => {
  reply(
    {
      data: [account],
      paging: { next: 'https://example.invalid/', cursors: { after: 'a+b' } },
    },
    { data: [{ ...account, id: '43', name: '' }] }
  );
  const items = await provider.pages('system');
  expect(items).toEqual(
    ['42', '43'].map((id) => ({
      id,
      pageId: id,
      name: id === '42' ? 'Sample' : 'sample',
      picture: { data: { url: 'photo' } },
    }))
  );
  expect(url(0).pathname).toMatch(/\/me\/assigned_instagram_accounts$/);
  expect(url(1).hostname).toBe('graph.facebook.com');
  expect(url(1).searchParams.get('after')).toBe('a+b');
});

it('only lists readable fallback IDs after an empty result', async () => {
  process.env.INSTAGRAM_FALLBACK_ACCOUNT_IDS = ' 41, invalid, 42';
  reply({ data: [] }, { error: {} }, account);
  expect(await provider.pages('system')).toEqual([
    expect.objectContaining({ id: '42' }),
  ]);
  expect(url(1).pathname).toMatch(/\/41$/);
  expect(url(2).pathname).toMatch(/\/42$/);
});

it('suggests fallback configuration if no accounts are available', async () => {
  reply({ data: [] });
  await expect(provider.pages('system')).rejects.toMatchObject({
    message: expect.stringContaining('INSTAGRAM_FALLBACK_ACCOUNT_IDS'),
  });
});

it('selects and reconnects without a Facebook page token', async () => {
  reply(account, { data: [account] }, account);
  const selected = await provider.fetchPageInformation('system', {
    id: '42',
    pageId: '42',
  });
  expect(selected).toEqual({
    id: '42',
    name: 'Sample',
    username: 'sample',
    picture: 'photo',
    access_token: 'system___system',
  });
  expect(await provider.reConnect('77', '42', 'system')).toEqual({
    id: '42',
    name: 'Sample',
    username: 'sample',
    picture: 'photo',
    accessToken: 'system___system',
  });
});

it('keeps scope login, extended user tokens and page tokens without config', async () => {
  delete process.env.INSTAGRAM_CONFIG_ID;
  const dialog = new URL((await provider.generateAuthUrl()).url);
  expect(dialog.searchParams.get('scope')).toContain('pages_show_list');
  expect(dialog.searchParams.has('config_id')).toBe(false);
  reply(
    token,
    { access_token: 'user' },
    {
      data: provider.scopes.map((permission) => ({
        permission,
        status: 'granted',
      })),
    },
    { id: '77', name: 'User' },
    {
      data: [
        {
          id: '44',
          instagram_business_account: { id: '42' },
          access_token: 'page',
        },
      ],
    },
    { data: [] },
    account,
    { access_token: 'page' },
    account
  );
  expect((await provider.authenticate(params)).accessToken).toBe('user');
  expect(url(1).searchParams.get('fb_exchange_token')).toBe('system');
  const [page] = await provider.pages('user');
  expect(page.pageId).toBe('44');
  expect((await provider.fetchPageInformation('user', page)).access_token).toBe(
    'page___user'
  );
});
