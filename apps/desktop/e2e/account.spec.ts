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

test('downloading a profile is hidden without EVULLY_API_URL', async ({ evully }) => {
  const { page } = evully;
  await page.getByRole('button', { name: 'Entendi' }).click();
  await expect(page.getByRole('button', { name: 'Criar perfil' })).toBeVisible();
  await expect(page.getByRole('button', { name: 'Baixar perfil da conta' })).toHaveCount(0);
});

test.describe('with an API configured', () => {
  // Port 9 (discard): nothing answers, and no test submits a form.
  test.use({ appEnv: { EVULLY_API_URL: 'http://127.0.0.1:9' } });

  test('offers sign-in, account creation with the terms and password reset (README §29.3)', async ({
    evully,
  }) => {
    const { page } = evully;
    await createProfile(page, 'Ana');
    await go(page, 'Configurações');
    await page.getByRole('tab', { name: 'Perfil' }).click();
    await expect(page.getByRole('heading', { name: 'Conta Evully' })).toBeVisible();
    await expect(page.getByRole('button', { name: 'Entrar e conectar' })).toBeVisible();

    await page.getByRole('button', { name: 'Criar conta' }).click();
    await expect(page.getByLabel('Nome')).toBeVisible();
    // Consent is never checked by default; the texts open in the app (BACKEND.md §14).
    await expect(page.getByLabel(/Li e aceito os Termos de uso/)).not.toBeChecked();
    await page.getByRole('button', { name: 'Termos de uso', exact: true }).click();
    const terms = page.getByRole('dialog', { name: 'Termos de uso' });
    await expect(terms).toContainText('Lucas Bueno de Camargo');
    await terms.getByRole('button', { name: 'Fechar' }).click();
    await expect(terms).toHaveCount(0);
    await page.getByRole('button', { name: 'Já tenho conta' }).click();
    await page.getByRole('button', { name: 'Esqueci a senha' }).click();
    await expect(page.getByRole('button', { name: 'Enviar código' })).toBeVisible();
  });

  test('offers to download a profile of the account on the first screen (BACKEND.md §7.2)', async ({
    evully,
  }) => {
    const { page } = evully;
    await page.getByRole('button', { name: 'Entendi' }).click();
    await page.getByRole('button', { name: 'Baixar perfil da conta' }).click();
    const dialog = page.getByRole('dialog', { name: 'Baixar perfil da conta' });
    await expect(dialog.getByLabel('E-mail')).toBeVisible();
    await dialog.getByRole('button', { name: 'Procurar perfis' }).click();
    await expect(dialog.getByRole('alert')).toHaveText('Informe um e-mail válido');
    await dialog.getByRole('button', { name: 'Cancelar' }).click();
    await expect(dialog).toHaveCount(0);
  });
});
