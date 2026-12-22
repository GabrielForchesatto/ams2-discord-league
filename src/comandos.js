// Definição dos comandos de barra. Registrados com: npm.cmd run comandos

const T = { STRING: 3, INTEGER: 4, BOOLEAN: 5, USER: 6, SUB: 1, ATTACHMENT: 11 };

const piloto = (name, description, required = false) => ({ type: T.STRING, name, description, required, autocomplete: true });
const corrida = { type: T.INTEGER, name: 'corrida', description: 'Corrida da noite', choices: [{ name: 'Corrida 1', value: 1 }, { name: 'Corrida 2', value: 2 }] };

export const COMANDOS = [
  { name: 'liga', description: 'Corridas, classificação e o seu perfil na liga' },
  {
    name: 'adm', description: 'Comandos dos organizadores da liga',
    options: [
      { type: T.SUB, name: 'configurar', description: 'Cria ou repara os canais, os cargos e os lembretes de corrida' },
      {
        type: T.SUB, name: 'temporada', description: 'Cria uma temporada e a torna a atual',
        options: [
          { type: T.STRING, name: 'nome', description: 'Ex.: Temporada 1', required: true, max_length: 60 },
          { type: T.STRING, name: 'pontos', description: 'Pontos por posição separados por vírgula (padrão 25,18,15,12,10,8,6,4,2,1)' },
          { type: T.INTEGER, name: 'pole', description: 'Pontos pela pole (padrão 1)', min_value: 0, max_value: 50 },
          { type: T.INTEGER, name: 'volta', description: 'Pontos pela volta mais rápida (padrão 1)', min_value: 0, max_value: 50 },
        ],
      },
      {
        type: T.SUB, name: 'etapa', description: 'Marca ou altera uma etapa da temporada atual',
        options: [
          { type: T.INTEGER, name: 'numero', description: 'Número da etapa', required: true, min_value: 1, max_value: 99 },
          { type: T.STRING, name: 'data', description: 'Dia, como 15/12/2026', required: true, max_length: 10 },
          { type: T.STRING, name: 'hora', description: 'Horário de Brasília, como 21:00', required: true, max_length: 5 },
          { type: T.STRING, name: 'pista', description: 'Pista', required: true, autocomplete: true, max_length: 80 },
          { type: T.STRING, name: 'carro', description: 'Carro ou categoria', max_length: 80 },
          { type: T.STRING, name: 'observacao', description: 'Aparece no aviso da etapa', max_length: 300 },
        ],
      },
      {
        type: T.SUB, name: 'usar', description: 'Usa uma corrida recebida do servidor numa etapa',
        options: [
          { type: T.STRING, name: 'recebida', description: 'Corrida recebida do servidor', required: true, autocomplete: true },
          { type: T.INTEGER, name: 'etapa', description: 'Número da etapa', required: true, min_value: 1 },
          { ...corrida, required: true },
        ],
      },
      {
        type: T.SUB, name: 'desfazer', description: 'Apaga o resultado de uma corrida da temporada atual',
        options: [{ type: T.INTEGER, name: 'etapa', description: 'Número da etapa', required: true, min_value: 1 }, { ...corrida, required: true }],
      },
      {
        type: T.SUB, name: 'punir', description: 'Desconta pontos de um piloto',
        options: [
          piloto('piloto', 'Piloto punido', true),
          { type: T.INTEGER, name: 'pontos', description: 'Pontos descontados', required: true, min_value: 1, max_value: 100 },
          { type: T.STRING, name: 'motivo', description: 'Aparece para todos em #avisos', required: true, max_length: 200 },
          { type: T.INTEGER, name: 'etapa', description: 'Número da etapa (padrão: a última corrida)', min_value: 1 },
          corrida,
        ],
      },
      {
        type: T.SUB, name: 'pago', description: 'Marca a inscrição do mês e dá o cargo de piloto da liga',
        options: [
          { type: T.USER, name: 'membro', description: 'Piloto', required: true },
          { type: T.BOOLEAN, name: 'pago', description: 'Desmarcar: escolha False (padrão True)' },
        ],
      },
      {
        type: T.SUB, name: 'vincular', description: 'Liga um membro do Discord ao nome dele nas corridas',
        options: [
          { type: T.USER, name: 'membro', description: 'Membro do servidor', required: true },
          piloto('piloto', 'Nome do piloto nas corridas', true),
        ],
      },
      {
        type: T.SUB, name: 'pix', description: 'Configura a chave Pix e o QR code da inscrição (use no #adm-liga)',
        options: [
          { type: T.STRING, name: 'chave', description: 'Chave Pix: CPF, CNPJ, e-mail, telefone ou aleatória', required: true, max_length: 140 },
          { type: T.ATTACHMENT, name: 'qrcode', description: 'Imagem do QR code (PNG ou JPG, até 1 MB). Sem ela, fica a anterior' },
          { type: T.STRING, name: 'valor', description: 'Valor do mês, como R$ 30,00', max_length: 40 },
          { type: T.STRING, name: 'recebedor', description: 'Nome de quem recebe, para o piloto conferir', max_length: 80 },
          { type: T.BOOLEAN, name: 'remover_qrcode', description: 'True para tirar o QR code e mandar só a chave' },
        ],
      },
      { type: T.SUB, name: 'atualizar', description: 'Refaz a mensagem do #liga e o painel dos ADMs' },
    ],
  },
];
