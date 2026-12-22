import { createProfile, expect, go, test } from './fixtures';

// Accounts exist only in development with EVULLY_API_URL until there is a
// public server (README §29.3). Nothing here reaches the network: the sign-in
// and the connection are covered by the desktop tests with a fake API and by
// the API's integration tests.

test('the account section is hidden without EVULLY_API_URL', async ({ evully }) => {
  const { page } = evully;
  await createProfile(page, 'Ana');
  await go(page, 'Configurações');
  await page.getByRole('tab', { name: 'Perfil' }).click();
  await expect(page.getByRole('button', { name: 'Exportar JSON' })).toBeVisible();
  await expect(page.getByRole('heading', { name: 'Conta Evully' })).toHaveCount(0);
});

test.describe('with an API configured', () => {
  // Port 9 (discard): nothing answers, and no test submits a form.
  test.use({ appEnv: { EVULLY_API_URL: 'http://127.0.0.1:9' } });

  test('offers sign-in, account creation and password reset (README §29.3)', async ({ evully }) => {
    const { page } = evully;
    await createProfile(page, 'Ana');
    await go(page, 'Configurações');
    await page.getByRole('tab', { name: 'Perfil' }).click();
    await expect(page.getByRole('heading', { name: 'Conta Evully' })).toBeVisible();
    await expect(page.getByRole('button', { name: 'Entrar e conectar' })).toBeVisible();

    await page.getByRole('button', { name: 'Criar conta' }).click();
    await expect(page.getByLabel('Nome')).toBeVisible();
    await page.getByRole('button', { name: 'Já tenho conta' }).click();
    await page.getByRole('button', { name: 'Esqueci a senha' }).click();
    await expect(page.getByRole('button', { name: 'Enviar código' })).toBeVisible();
  });
});
