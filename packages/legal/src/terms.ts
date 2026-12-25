import { LEGAL_VERSION } from '@evully/domain';
import { CONTROLLER } from './controller';
import type { LegalText } from './types';

/** Termos de uso (README §27, §29). */
export const TERMS_OF_USE: LegalText = {
  slug: 'termos',
  title: 'Termos de uso',
  version: LEGAL_VERSION,
  summary:
    'O Evully é um aplicativo para registrar e acompanhar peso, medidas, alimentação, treinos, cardio, hábitos e sono. Ele não substitui um profissional de saúde. Estes termos valem para o aplicativo e para a conta Evully.',
  sections: [
    {
      title: 'Quem oferece o Evully',
      paragraphs: [
        `O Evully é oferecido por ${CONTROLLER.name}, ${CONTROLLER.kind}. Contato: ${CONTROLLER.email}.`,
      ],
    },
    {
      title: 'O que o Evully faz',
      paragraphs: [
        'O Evully guarda os registros que você faz e mostra cálculos, gráficos e lembretes a partir deles. Os dados ficam no seu computador. A conta Evully é opcional e serve para sincronizar perfis entre seus aparelhos.',
      ],
    },
    {
      title: 'Não é orientação médica',
      paragraphs: [
        'O Evully não faz diagnóstico, não prescreve dieta, treino nem medicamento e não substitui médico, nutricionista ou profissional de educação física. Cálculos e sugestões do aplicativo são informativos. Antes de mudar sua alimentação ou rotina de exercícios, procure um profissional.',
      ],
    },
    {
      title: 'Sua conta',
      paragraphs: [],
      items: [
        'Você precisa ter 18 anos ou mais para criar uma conta.',
        'As informações do cadastro devem ser verdadeiras, e o e-mail precisa ser seu.',
        'Você é responsável por manter a senha em segredo e por avisar se suspeitar de uso indevido.',
        'Perfis de outras pessoas, inclusive de crianças e adolescentes, só podem ser criados com a autorização delas ou do responsável legal.',
      ],
    },
    {
      title: 'Uso permitido',
      paragraphs: [
        'Você pode usar o Evully para fins pessoais e familiares. Não é permitido tentar acessar dados de outras contas, sobrecarregar ou atacar o servidor, contornar limites de segurança ou usar o serviço para algo ilegal.',
      ],
    },
    {
      title: 'Seus dados',
      paragraphs: [
        'Os dados que você registra são seus. Usamos esses dados apenas para oferecer o serviço, como descrito na Política de privacidade, que faz parte destes termos. Você pode exportar ou excluir sua conta a qualquer momento.',
      ],
    },
    {
      title: 'Disponibilidade',
      paragraphs: [
        'O Evully está em desenvolvimento e o serviço da conta pode ficar indisponível, mudar ou ter falhas. O aplicativo para computador continua funcionando sem a conta. Recomendamos manter os backups automáticos ativados.',
        'Na medida permitida pela lei, não respondemos por perdas causadas por indisponibilidade do serviço, por decisões tomadas apenas com base nos dados do aplicativo ou por uso contrário a estes termos.',
      ],
    },
    {
      title: 'Encerramento',
      paragraphs: [
        'Você pode excluir a conta quando quiser. Podemos suspender ou encerrar uma conta que viole estes termos, avisando antes sempre que possível. O encerramento da conta não apaga os dados que estão no seu computador.',
      ],
    },
    {
      title: 'Mudanças nestes termos',
      paragraphs: [
        'Quando estes termos mudarem, você será avisado no aplicativo e a sincronização só continua depois que você aceitar a nova versão. Se não concordar, você pode continuar usando o Evully sem conta ou excluir a conta.',
      ],
    },
    {
      title: 'Lei aplicável',
      paragraphs: [
        'Estes termos seguem as leis do Brasil, incluindo o Código de Defesa do Consumidor, o Marco Civil da Internet e a Lei Geral de Proteção de Dados. Fica eleito o foro do seu domicílio.',
      ],
    },
  ],
};
