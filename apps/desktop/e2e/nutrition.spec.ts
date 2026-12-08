import { createProfile, expect, go, test } from './fixtures';

test('registers a meal with a food from the catalog', async ({ evully }) => {
  const { page } = evully;
  await createProfile(page, 'Ana');
  await go(page, 'Nutrição');
  await page.getByRole('button', { name: 'Pular e usar o padrão' }).click();

  await page.getByRole('tab', { name: 'Alimentos' }).click();
  const food = page.getByRole('region', { name: 'Novo alimento' });
  await food.getByRole('textbox', { name: 'Nome', exact: true }).fill('Arroz branco');
  await food.getByRole('textbox', { name: 'Calorias (kcal)' }).fill('130');
  await food.getByRole('textbox', { name: 'Proteína (g)' }).fill('2,5');
  await food.getByRole('textbox', { name: 'Carboidratos (g)' }).fill('28');
  await food.getByRole('textbox', { name: 'Gorduras (g)' }).fill('0,3');
  await food.getByRole('button', { name: 'Salvar alimento' }).click();
  await expect(page.getByRole('region', { name: 'Catálogo' })).toContainText('Arroz branco');

  await page.getByRole('tab', { name: 'Dia' }).click();
  const lunch = page.getByRole('region', { name: 'Almoço' });
  await lunch.getByRole('button', { name: 'Adicionar alimento' }).click();
  await lunch.getByRole('searchbox').fill('Arroz');
  await lunch.getByRole('button', { name: 'Arroz branco' }).click();
  await lunch.getByRole('textbox', { name: 'Quantidade (g)' }).fill('150');
  await lunch.getByRole('button', { name: 'Adicionar' }).click();

  await expect(lunch).toContainText('Arroz branco');
  // 150 g of 130 kcal per 100 g.
  await expect(page.getByRole('region', { name: 'Total do dia' })).toContainText('195 kcal');

  // Saved toggles show the new state at once (DESIGN.md §6).
  const consumed = lunch.getByRole('checkbox', { name: /Arroz branco/ });
  await consumed.check();
  await expect(consumed).toBeFocused();
  await expect(page.getByRole('region', { name: 'Total do dia' })).toContainText(
    'Consumido195 kcal',
  );
  // README §20.3: the eaten calories by macronutrient, with the share beside each color.
  const composition = page.getByRole('region', { name: 'Composição do dia' });
  await expect(composition.getByRole('img', { name: /Carboidratos, 42 g, 90%/ })).toBeVisible();
  await expect(composition).toContainText('Proteína');
  await expect(composition).toContainText('8%');
});

test('tracks macros against the profile targets (README §9.6)', async ({ evully }) => {
  const { page } = evully;
  await createProfile(page, 'Ana');
  await go(page, 'Configurações');
  await page.getByRole('tab', { name: 'Nutrição' }).click();
  await page.getByRole('textbox', { name: 'Calorias (kcal)' }).fill('2000');
  await page.getByRole('textbox', { name: 'Proteína (g)' }).fill('120');
  await page.getByRole('button', { name: 'Salvar metas' }).click();
  await expect(page.getByRole('region', { name: 'Metas nutricionais' })).toContainText(
    'Metas atuais desde',
  );

  await go(page, 'Nutrição');
  await page.getByRole('button', { name: 'Pular e usar o padrão' }).click();
  const total = page.getByRole('region', { name: 'Total do dia' });
  await expect(total).toContainText('0 / 2.000 kcal');
  await expect(total).toContainText('0 / 120 g');
  await expect(total).not.toContainText('Sem metas definidas.');
});

test('reads a food composition from the TACO, offline (README §9.10)', async ({ evully }) => {
  const { page } = evully;
  await createProfile(page, 'Ana');
  await go(page, 'Nutrição');
  await page.getByRole('button', { name: 'Pular e usar o padrão' }).click();

  await page.getByRole('tab', { name: 'Composição' }).click();
  await page.getByRole('searchbox', { name: 'Buscar na TACO' }).fill('frango grelhado sem pele');
  await page.getByRole('button', { name: /Frango, peito, sem pele, grelhado/ }).click();

  const detail = page.getByRole('region', { name: 'Frango, peito, sem pele, grelhado' });
  const main = detail.getByRole('table', { name: 'Energia e macronutrientes' });
  await expect(main.getByRole('row', { name: /Proteína/ })).toContainText('32 g');
  await expect(main.getByRole('row', { name: /Fibra alimentar/ })).toContainText('não se aplica');
  await expect(
    detail.getByRole('table', { name: 'Micronutrientes em destaque' }).getByRole('row', {
      name: /Vitamina C/,
    }),
  ).toContainText('sem dado');
  await expect(detail).toContainText('NEPA/UNICAMP');
  await expect(detail).toContainText('Alimento nº 410');

  // README §9.10: the values for a quantity, beside the column per 100 g.
  await detail.getByRole('textbox', { name: 'Calcular para (g)' }).fill('150');
  await expect(main.getByRole('columnheader', { name: 'Em 150 g' })).toBeVisible();
  await expect(main.getByRole('row', { name: /Proteína/ })).toContainText('48 g');
  await expect(main.getByRole('row', { name: /Fibra alimentar/ })).toContainText(
    'não se aplicanão se aplica',
  );

  // "Usar este alimento" creates the catalog item once, then opens it.
  await detail.getByRole('button', { name: 'Usar este alimento' }).click();
  await expect(detail.getByRole('status')).toContainText('foi adicionado aos Alimentos');
  await detail.getByRole('button', { name: 'Usar este alimento' }).click();
  await expect(detail.getByRole('status')).toContainText('já está nos Alimentos');
  await detail.getByRole('button', { name: 'Ver em Alimentos' }).click();
  const form = page.getByRole('region', { name: 'Editar alimento' });
  await expect(form.getByRole('textbox', { name: 'Nome', exact: true })).toHaveValue(
    'Frango, peito, sem pele, grelhado',
  );
  await expect(form.getByRole('textbox', { name: 'Proteína (g)' })).toBeDisabled();
  await expect(page.getByRole('region', { name: 'Catálogo' })).toContainText('TACO nº 410');
  await expect(page.getByRole('region', { name: 'Catálogo' })).toContainText('1 alimento');

  // The meal flow is the same as for any catalog food.
  await page.getByRole('tab', { name: 'Dia' }).click();
  const lunch = page.getByRole('region', { name: 'Almoço' });
  await lunch.getByRole('button', { name: 'Adicionar alimento' }).click();
  await lunch.getByRole('searchbox').fill('frango');
  await lunch.getByRole('button', { name: /Frango, peito, sem pele, grelhado/ }).click();
  await lunch.getByRole('textbox', { name: 'Quantidade (g)' }).fill('100');
  await lunch.getByRole('button', { name: 'Adicionar' }).click();
  await expect(page.getByRole('region', { name: 'Total do dia' })).toContainText('159,2 kcal');

  // README §9.10: eaten, its micronutrients add up; missing data is flagged, never 0.
  await lunch.getByRole('checkbox', { name: /Frango, peito/ }).check();
  const micronutrients = page.getByRole('table', { name: 'Micronutrientes do dia' });
  await expect(micronutrients.getByRole('row', { name: /Fibra alimentar/ })).toContainText(
    'completo',
  );
  await expect(micronutrients.getByRole('row', { name: /Vitamina C/ })).toContainText(
    'sem dadoincompleto: dado em 0 de 1 item',
  );

  // A food without its macronutrients in the TACO cannot become a catalog item.
  await page.getByRole('tab', { name: 'Composição' }).click();
  await page.getByRole('searchbox', { name: 'Buscar na TACO' }).fill('leite vaca integral');
  await page.getByRole('button', { name: /^Leite, de vaca, integral sem dado/ }).click();
  const milk = page.getByRole('region', { name: 'Leite, de vaca, integral' });
  await expect(milk).toContainText('não pode ir para o catálogo');
  await expect(milk.getByRole('button', { name: 'Usar este alimento' })).toHaveCount(0);
});
