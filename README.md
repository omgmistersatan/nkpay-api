# 🚀 NKPay API — API Pix Completa

API Pix para Node.js com todas as funcionalidades: envio, recebimento, QR Code, Copia e Cola, Pix Automático e webhooks.

---

## 📦 Instalação

```bash
# Clonar o repositório
git clone <repo-url>
cd nkpay-api

# Instalar dependências
npm install

# Configurar variáveis de ambiente
cp .env.example .env
# Edite o arquivo .env com sua chave Pix

# Iniciar o servidor
npm start
# ou modo dev (com auto-reload):
npm run dev
```

---

## 📡 Endpoints

### Geral

| Método | Rota | Descrição |
|--------|------|-----------|
| GET | `/` | Informações da API |
| GET | `/health` | Health check |
| GET | `/pix/key-types` | Listar tipos de chave Pix |
| GET | `/pix/validate-key?key=&type=` | Validar chave Pix |

### Cobranças

| Método | Rota | Descrição |
|--------|------|-----------|
| POST | `/pix/charge` | Criar cobrança (estática ou dinâmica) |
| POST | `/pix/payload` | Gerar payload (Copia e Cola) |
| POST | `/pix/qrcode` | Gerar QR Code (dataurl, svg ou buffer) |

### Transferências

| Método | Rota | Descrição |
|--------|------|-----------|
| POST | `/pix/send` | Enviar Pix (transferência imediata) |
| GET | `/pix/transactions` | Listar transações |
| GET | `/pix/transaction/:id` | Consultar transação por ID |

### Webhook

| Método | Rota | Descrição |
|--------|------|-----------|
| POST | `/pix/webhook` | Receber notificação de pagamento |

### Pix Automático (Recorrência)

| Método | Rota | Descrição |
|--------|------|-----------|
| POST | `/pix/auto-payment` | Criar pagamento automático |
| GET | `/pix/auto-payments` | Listar pagamentos automáticos |
| GET | `/pix/auto-payment/:id` | Consultar pagamento automático |
| DELETE | `/pix/auto-payment/:id` | Cancelar pagamento automático |
| POST | `/pix/auto-payment/process` | Processar pagamentos pendentes (dev) |

### Simulação (apenas desenvolvimento)

| Método | Rota | Descrição |
|--------|------|-----------|
| POST | `/pix/simulate/:id` | Simular recebimento de pagamento |

---

## 📖 Exemplos de Uso

### Gerar Payload (Copia e Cola)

```bash
curl -X POST http://localhost:3000/pix/payload \
  -H "Content-Type: application/json" \
  -d '{
    "pixKey": "12345678901",
    "amount": "50.00",
    "ownerName": "João Silva",
    "ownerCity": "SAO PAULO"
  }'
```

### Criar Cobrança com QR Code

```bash
curl -X POST http://localhost:3000/pix/charge \
  -H "Content-Type: application/json" \
  -d '{
    "pixKey": "12345678901",
    "amount": 100.50,
    "ownerName": "NKPay",
    "ownerCity": "SAO PAULO",
    "description": "Pedido #1234"
  }'
```

### Gerar QR Code

```bash
# Data URL (base64)
curl -X POST http://localhost:3000/pix/qrcode \
  -H "Content-Type: application/json" \
  -d '{"pixKey": "12345678901", "amount": "25.00"}'

# Buffer (imagem PNG direta)
curl -X POST http://localhost:3000/pix/qrcode \
  -H "Content-Type: application/json" \
  -d '{"pixKey": "12345678901", "format": "buffer"}' \
  --output qrcode.png
```

### Enviar Pix

```bash
curl -X POST http://localhost:3000/pix/send \
  -H "Content-Type: application/json" \
  -d '{
    "pixKey": "chave-destinatario@email.com",
    "amount": 250.00,
    "ownerName": "Destinatário",
    "description": "Pagamento de serviço"
  }'
```

### Criar Pagamento Automático (Recorrência)

```bash
curl -X POST http://localhost:3000/pix/auto-payment \
  -H "Content-Type: application/json" \
  -d '{
    "pixKey": "12345678901",
    "amount": 99.90,
    "frequency": "monthly",
    "startDate": "2025-01-15T10:00:00.000Z",
    "endDate": "2025-12-15T10:00:00.000Z",
    "description": "Assinatura mensal",
    "maxPayments": 12
  }'
```

### Simular Pagamento (Dev)

```bash
# Primeiro, crie uma cobrança e pegue o ID retornado, depois:
curl -X POST http://localhost:3000/pix/simulate/ID_DA_TRANSACAO \
  -H "Content-Type: application/json" \
  -d '{"payer": {"name": "Maria Santos", "document": "12345678901"}}'
```

---

## 🔑 Tipos de Chave Pix

| Tipo | Formato | Exemplo |
|------|---------|---------|
| `cpf` | 11 dígitos | `12345678901` |
| `cnpj` | 14 dígitos | `12345678000195` |
| `email` | email válido | `user@email.com` |
| `phone` | +DDI + DDD + número | `+5511999998888` |
| `random` | UUID v4 | `12345678-1234-1234-1234-123456789abc` |

---

## 📁 Estrutura do Projeto

```
nkpay-api/
├── .env.example          # Variáveis de ambiente (template)
├── .gitignore
├── package.json
└── src/
    ├── index.js          # Servidor Express
    ├── config/
    │   └── env.js        # Configuração de ambiente
    ├── controllers/
    │   └── pixController.js  # Handlers HTTP
    ├── middleware/
    │   └── errorHandler.js   # Tratamento de erros
    ├── routes/
    │   └── pix.js        # Definição de rotas
    ├── services/
    │   ├── pixPayload.js  # Gerador de payload EMV TLV
    │   ├── pixService.js  # Lógica de negócio
    │   └── qrCode.js      # Geração de QR Code
    └── utils/
        └── crc16.js       # CRC16-CCITT (checksum BR Code)
```

---

## 🏗️ Arquitetura

- **Payload EMV TLV**: Geração de payload no padrão BR Code (BACEN) com CRC16-CCITT
- **QR Code**: Geração em 3 formatos (Data URL, SVG, Buffer PNG)
- **Storage**: In-memory Map (substituir por banco em produção)
- **Webhook**: Endpoint para receber notificações de pagamento
- **Simulação**: Modo dev com simulação de pagamentos e processamento assíncrono

---

## ⚠️ Produção

Esta API funciona como base sólida para integração com APIs bancárias. Para produção:

1. **Banco de dados**: Substituir o `Map` em memória por PostgreSQL, MongoDB ou similar
2. **mTLS**: Configurar certificados cliente para autenticação com a API do banco
3. **Webhook validation**: Validar assinatura HMAC das notificações do banco
4. **Rate limiting**: Adicionar rate limiter (express-rate-limit)
5. **Logging**: Integrar Winston ou Pino para logs estruturados
6. **Segurança**: Adicionar autenticação JWT nos endpoints

---

## 📄 Licença

MIT
