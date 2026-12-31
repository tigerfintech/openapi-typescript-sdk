# Tiger OpenAPI TypeScript SDK

TypeScript SDK for Tiger Brokers OpenAPI — market data, trading, account management, and real-time push notifications.

[![npm version](https://img.shields.io/npm/v/@tigeropenapi/tigeropen.svg)](https://www.npmjs.com/package/@tigeropenapi/tigeropen)
[![License: MIT](https://img.shields.io/badge/License-MIT-yellow.svg)](https://opensource.org/licenses/MIT)

## Features

- Market data queries (quotes, klines, depth, options, futures)
- News queries for a single stock and market highlights
- Order placement, modification, cancellation, and account queries
- Real-time push via TCP + TLS + Protobuf (quotes, trades, account events)
- RSA request signing and Tiger public key response verification
- Auto-discovery of configuration from properties files
- ESM and CommonJS dual-package support

## Installation

```bash
npm install @tigeropenapi/tigeropen
# or
yarn add @tigeropenapi/tigeropen
# or
pnpm add @tigeropenapi/tigeropen
```

Requires Node.js >= 16.0.0.

## Quick Start

```typescript
import { createClientConfig } from '@tigeropenapi/tigeropen';
import { HttpClient } from '@tigeropenapi/tigeropen/client/http-client';
import { QuoteClient } from '@tigeropenapi/tigeropen/quote/quote-client';

// Auto-discovers ~/.tigeropen/tiger_openapi_config.properties
const config = createClientConfig();

const httpClient = new HttpClient(config);
const qc = new QuoteClient(httpClient);

const states = await qc.marketState('US');
console.log('Market state:', states);
```

## Configuration

Configuration values are resolved with the following priority:

**environment variables > code options > config file > defaults**

### Method 1: Properties file (explicit path)

Point directly to a properties file:

```typescript
import { createClientConfig } from '@tigeropenapi/tigeropen';

const config = createClientConfig({
  propertiesFilePath: '/path/to/tiger_openapi_config.properties',
});
```

File format:

```properties
tiger_id=your_developer_id
private_key=your_rsa_private_key
account=your_trading_account
```

### Method 2: Auto-discovery

When called with no arguments, `createClientConfig()` automatically searches for `tiger_openapi_config.properties` in these locations (in order):

1. `./tiger_openapi_config.properties` (current working directory)
2. `~/.tigeropen/tiger_openapi_config.properties` (home directory)

```typescript
import { createClientConfig } from '@tigeropenapi/tigeropen';

// No arguments — auto-discovers config from well-known locations
const config = createClientConfig();
```

This is the simplest approach — just place a `tiger_openapi_config.properties` file in your project root or `~/.tigeropen/` directory.

### Method 3: Code options

Pass configuration values directly:

```typescript
import { createClientConfig } from '@tigeropenapi/tigeropen';

const config = createClientConfig({
  tigerId: 'your_tiger_id',
  privateKey: 'your_rsa_private_key',
  account: 'your_account',
});
```

### Method 4: Environment variables

Set the following environment variables:

```bash
export TIGEROPEN_TIGER_ID=your_developer_id
export TIGEROPEN_PRIVATE_KEY=your_rsa_private_key
export TIGEROPEN_ACCOUNT=your_trading_account
```

Then create the config without any arguments:

```typescript
const config = createClientConfig();
```

Environment variables always take the highest priority and override values from code or config files.

### Config options

| Field | Description | Required | Default |
|-------|-------------|----------|---------|
| `tigerId` | Developer ID | Yes | — |
| `privateKey` | RSA private key | Yes | — |
| `account` | Trading account | No | — |
| `language` | Language (`zh_CN` / `en_US`) | No | `zh_CN` |
| `timeout` | Request timeout (seconds) | No | `15` |

### Response signature verification

The SDK includes the Tiger public key (`tigerPublicKey` field in `ClientConfig`) for verifying that API responses originate from Tiger's servers and have not been tampered with.

## Market Data

```typescript
import { HttpClient } from '@tigeropenapi/tigeropen/client/http-client';
import { QuoteClient } from '@tigeropenapi/tigeropen/quote/quote-client';

const httpClient = new HttpClient(config);
const qc = new QuoteClient(httpClient);

// Market status
const states = await qc.marketState('US');

// Real-time quotes
const quotes = await qc.quoteRealTime(['AAPL', 'TSLA']);

// K-line data
const klines = await qc.kline('AAPL', 'day');

// Intraday timeline
const timeline = await qc.timeline(['AAPL']);

// Order book depth
const depth = await qc.quoteDepth('AAPL');

// Option expirations
const expiry = await qc.optionExpiration('AAPL');

// Option chain
const chain = await qc.optionChain('AAPL', '2024-01-19');

// Futures exchanges
const exchanges = await qc.futureExchange();
```

## Trading

Use `getContractV3` to query one trading contract with API version 3.0. Options require the underlying symbol, expiry, strike, and right. The result is a single contract or `undefined` when absent. `orderCapabilities` is available when returned by the account's trading service. The legacy `getContract(symbol, secType)` keeps its API 2.0 list response.

```typescript
import { TradeClient, type ContractRequest } from '@tigeropenapi/tigeropen';

const trade = TradeClient.fromConfig(config, config.account, config.secretKey);
const request: ContractRequest = {
  symbol: 'AAPL', secType: 'OPT', expiry: '20270115', strike: 200, right: 'CALL',
};
const contract = await trade.getContractV3(request);
console.log(contract?.orderCapabilities);
```

```typescript
import { HttpClient } from '@tigeropenapi/tigeropen/client/http-client';
import { TradeClient } from '@tigeropenapi/tigeropen/trade/trade-client';

const httpClient = new HttpClient(config);
const tc = new TradeClient(httpClient, config.account);

// Build a limit order
const order = {
  symbol: 'AAPL',
  secType: 'STK',
  action: 'BUY',
  orderType: 'LMT',
  totalQuantity: 100,
  limitPrice: 150.0,
  timeInForce: 'DAY',
};

// Place order
const result = await tc.placeOrder(order);

// Preview order (no actual submission)
const preview = await tc.previewOrder(order);

// Modify order
await tc.modifyOrder(orderId, { ...order, limitPrice: 155.0 });

// Cancel order
await tc.cancelOrder(orderId);

// Query orders
const orders = await tc.orders();

// Query positions
const positions = await tc.positions();

// Query assets
const assets = await tc.assets();
```

## News

The SDK exposes two news query APIs. Both are routed to the **main gateway** (never the quote server):

| API | method | Description |
|-----|--------|-------------|
| Stock news | `news_stock_list` | News list for a single symbol, paged by `pageCount` / `pageSize` |
| Market highlights | `news_highlight_list` | Market highlights, paged by the `lastId` cursor |

```typescript
import { createClientConfig } from '@tigeropenapi/tigeropen';
import { NewsClient } from '@tigeropenapi/tigeropen';

const config = createClientConfig();
const nc = NewsClient.fromConfig(config); // main-gateway routing

// Stock news for a single symbol
const page = await nc.getStockNews({ symbol: 'AAPL', lang: 'zh_CN', pageCount: 1, pageSize: 20 });
for (const item of page.items) {
  console.log(item.title, '—', item.url);
}

// Market highlights (first page starts from the newest)
const highlights = await nc.getMarketNews({ lang: 'zh_CN' });
// Next page: pass the id of the last item back as lastId
const lastId = highlights.items[highlights.items.length - 1]?.id;
const nextPage = await nc.getMarketNews({ lastId });
```

### Stock News

Parameters:

| Parameter | Required | Description |
|-----------|:--------:|-------------|
| `symbol` | Yes | Stock symbol. **Single symbol only** (batch queries are not supported) |
| `lang` | No | `zh_CN` / `zh_TW` / `en_US` |
| `pageCount` | No | Page number, default 1, must be >= 1 |
| `pageSize` | No | Page size, default 20, range 1–50 |

### Market Highlights

Parameters:

| Parameter | Required | Description |
|-----------|:--------:|-------------|
| `lang` | No | Same as above |
| `lastId` | No | Cursor. Omit to start from the newest; pass the `id` of the last item of the current page to get the next page. This is the only pagination path (the API has no `pageCount` / `pageSize`) |

### Response Structure

Both APIs return the same `NewsPage` shape:

| Field | Type | Description |
|-------|------|-------------|
| `items` | `NewsItem[]` | News items on the current page (empty items is a successful response) |
| `pageCount` | number | Current page number (always 1 for market highlights) |
| `pageSize` | number | Page size |
| `totalPage` | number | Total number of pages |
| `totalSize` | number | Total number of items |

`NewsItem`:

| Field | Type | Description |
|-------|------|-------------|
| `id` | string | News ID (also the `lastId` cursor source for highlights) |
| `title` | string | Title |
| `summary` | string | Summary |
| `pubTimestamp` | number | Publish timestamp in seconds |
| `url` | string | Link to the original article |

## Generic Execute

For APIs not yet wrapped by the SDK, use `HttpClient.execute` directly:

```typescript
const httpClient = new HttpClient(config);

const resp = await httpClient.execute('market_state', JSON.stringify({ market: 'US' }));
console.log('Raw response:', resp);
```

## Real-Time Push

The push client connects to Tiger's push server over a **TCP + TLS** connection using varint32 length-prefixed **Protobuf** framing. It supports automatic reconnection and heartbeat keep-alive.

Callback data types are Protobuf-generated types (e.g. `QuoteData`, `OrderStatusData`, `AssetData`, `PositionData`).

```typescript
import { PushClient } from '@tigeropenapi/tigeropen/push/push-client';
import type { QuoteData } from '@tigeropenapi/tigeropen/push/pb/QuoteData';
import type { OrderStatusData } from '@tigeropenapi/tigeropen/push/pb/OrderStatusData';
import type { AssetData } from '@tigeropenapi/tigeropen/push/pb/AssetData';
import type { PositionData } from '@tigeropenapi/tigeropen/push/pb/PositionData';

const pc = new PushClient(config);

pc.setCallbacks({
  onQuote: (data: QuoteData) => {
    console.log(`Quote: ${data.symbol} price=${data.latestPrice}`);
  },
  onOrder: (data: OrderStatusData) => {
    console.log(`Order: ${data.symbol} status=${data.status}`);
  },
  onAsset: (data: AssetData) => console.log('Asset update'),
  onPosition: (data: PositionData) => console.log('Position update'),
  onConnect: () => console.log('Connected'),
  onDisconnect: () => console.log('Disconnected'),
  onError: (err) => console.error('Error:', err),
});

// Connect (authenticates over TLS)
await pc.connect();

// Subscribe to real-time quotes
pc.subscribeQuote(['AAPL', 'TSLA']);

// Subscribe to account events
pc.subscribeAsset();
pc.subscribeOrder();
pc.subscribePosition();

// Unsubscribe
pc.unsubscribeQuote(['TSLA']);

// Disconnect
pc.disconnect();
```

### Available subscriptions

| Method | Data type | Callback |
|--------|-----------|----------|
| `subscribeQuote(symbols)` | Stock quotes | `onQuote(QuoteData)` |
| `subscribeTick(symbols)` | Trade ticks | `onTick(TradeTickData)` |
| `subscribeDepth(symbols)` | Order book depth | `onDepth(QuoteDepthData)` |
| `subscribeOption(symbols)` | Option quotes | `onOption(QuoteData)` |
| `subscribeFuture(symbols)` | Futures quotes | `onFuture(QuoteData)` |
| `subscribeKline(symbols)` | K-line data | `onKline(KlineData)` |
| `subscribeAsset(account?)` | Asset changes | `onAsset(AssetData)` |
| `subscribeAsset(options)` | Asset changes, `{ account?, assetQuoteType? }` | `onAsset(AssetData)` |
| `subscribePosition(account?)` | Position changes | `onPosition(PositionData)` |
| `subscribePosition(options)` | Position changes, `{ account?, assetQuoteType? }` | `onPosition(PositionData)` |
| `subscribeOrder(account?)` | Order status | `onOrder(OrderStatusData)` |
| `subscribeTransaction(account?)` | Transactions | `onTransaction(OrderTransactionData)` |

`assetQuoteType` selects the quote basis of the pushed asset / position data —
`'ETH'`, `'RTH'` or `'OVERNIGHT'`. Omit it to keep the server default.

```typescript
pc.subscribeAsset({ assetQuoteType: 'OVERNIGHT' });
pc.subscribePosition({ account: 'U1234567', assetQuoteType: 'RTH' });
```

The same enum name is accepted as `assetQuoteType` on the HTTP side by
`getPositions` / `getAssets` / `getPrimeAssets` / `getAggregateAssets`
(wire name `asset_quote_type`).

## Project Structure

```
openapi-typescript-sdk/
├── src/
│   ├── config/    # Configuration management
│   ├── signer/    # RSA request signing
│   ├── client/    # HTTP client
│   ├── model/     # Data models and order helpers
│   ├── quote/     # Quote client (market data)
│   ├── trade/     # Trade client (orders, positions, assets)
│   ├── news/      # News client (stock news, market highlights)
│   ├── push/      # TCP+TLS push client (Protobuf)
│   ├── logger/    # Logger
│   └── index.ts   # Public exports
├── proto/         # Protobuf schema definitions
├── examples/      # Usage examples
└── tests/         # Unit tests
```

## ESM and CommonJS

```typescript
// ESM
import { createClientConfig } from '@tigeropenapi/tigeropen';

// CommonJS
const { createClientConfig } = require('@tigeropenapi/tigeropen');
```

## References

- [TypeScript SDK Documentation](https://docs.itigerup.com/docs/typescript)
- [Tiger Brokers OpenAPI Docs](https://docs-en.itigerup.com/docs/)
- [npm package](https://www.npmjs.com/package/@tigeropenapi/tigeropen)

## Conditional orders and MOO/MOC

Set `conditions` explicitly; the SDK exports `OrderConditionType`, `OrderConditionOperator`, and
`OrderConditionConjunction` for convenience. Use the same explicit `triggerCount` on creation and
its preview when needed, and do not copy it to modification requests. OCA and attached-order
helpers do not generate conditions for legs. `mooOrder` and `mocOrder` default to regular trading
hours for eligible US STK/FCN orders. Availability is session-dependent and excludes paper trading.

The existing integration suite has one ordinary conditional BUY limit-order round trip.
OCA condition serialization is covered by offline tests.

## License

[MIT License](LICENSE)

---

# Tiger OpenAPI TypeScript SDK（中文）

老虎证券 OpenAPI TypeScript SDK —— 行情查询、交易下单、账户管理和实时推送。

[![npm version](https://img.shields.io/npm/v/@tigeropenapi/tigeropen.svg)](https://www.npmjs.com/package/@tigeropenapi/tigeropen)
[![License: MIT](https://img.shields.io/badge/License-MIT-yellow.svg)](https://opensource.org/licenses/MIT)

## 功能特性

- 行情查询（报价、K 线、深度、期权、期货）
- 资讯查询（个股新闻、市场要闻）
- 订单操作（下单、改单、撤单）和账户查询
- 实时推送：TCP + TLS + Protobuf（行情、成交、账户事件）
- RSA 请求签名和老虎公钥响应验签
- 自动发现配置文件
- ESM 和 CommonJS 双模块支持

## 安装

```bash
npm install @tigeropenapi/tigeropen
# 或
yarn add @tigeropenapi/tigeropen
# 或
pnpm add @tigeropenapi/tigeropen
```

需要 Node.js >= 16.0.0。

## 快速开始

```typescript
import { createClientConfig } from '@tigeropenapi/tigeropen';
import { HttpClient } from '@tigeropenapi/tigeropen/client/http-client';
import { QuoteClient } from '@tigeropenapi/tigeropen/quote/quote-client';

// 自动发现 ~/.tigeropen/tiger_openapi_config.properties
const config = createClientConfig();

const httpClient = new HttpClient(config);
const qc = new QuoteClient(httpClient);

const states = await qc.marketState('US');
console.log('市场状态:', states);
```

## 配置

配置值按以下优先级解析：

**环境变量 > 代码参数 > 配置文件 > 默认值**

### 方式一：配置文件（指定路径）

直接指定配置文件路径：

```typescript
import { createClientConfig } from '@tigeropenapi/tigeropen';

const config = createClientConfig({
  propertiesFilePath: '/path/to/tiger_openapi_config.properties',
});
```

文件格式：

```properties
tiger_id=你的开发者ID
private_key=你的RSA私钥
account=你的交易账户
```

### 方式二：自动发现

不传任何参数时，`createClientConfig()` 会自动按以下顺序搜索 `tiger_openapi_config.properties`：

1. `./tiger_openapi_config.properties`（当前工作目录）
2. `~/.tigeropen/tiger_openapi_config.properties`（用户主目录）

```typescript
import { createClientConfig } from '@tigeropenapi/tigeropen';

// 无参数 —— 自动从常见位置发现配置
const config = createClientConfig();
```

最简单的方式 —— 只需将 `tiger_openapi_config.properties` 文件放在项目根目录或 `~/.tigeropen/` 目录下。

### 方式三：代码传参

直接传入配置值：

```typescript
import { createClientConfig } from '@tigeropenapi/tigeropen';

const config = createClientConfig({
  tigerId: 'your_tiger_id',
  privateKey: 'your_rsa_private_key',
  account: 'your_account',
});
```

### 方式四：环境变量

设置以下环境变量：

```bash
export TIGEROPEN_TIGER_ID=你的开发者ID
export TIGEROPEN_PRIVATE_KEY=你的RSA私钥
export TIGEROPEN_ACCOUNT=你的交易账户
```

然后无参数创建配置：

```typescript
const config = createClientConfig();
```

环境变量优先级最高，会覆盖代码参数和配置文件中的值。

### 配置项

| 字段 | 说明 | 必填 | 默认值 |
|------|------|------|--------|
| `tigerId` | 开发者 ID | 是 | — |
| `privateKey` | RSA 私钥 | 是 | — |
| `account` | 交易账户 | 否 | — |
| `language` | 语言（`zh_CN` / `en_US`） | 否 | `zh_CN` |
| `timeout` | 请求超时（秒） | 否 | `15` |

### 响应签名验证

SDK 内置了老虎公钥（`ClientConfig` 中的 `tigerPublicKey` 字段），用于验证 API 响应来自老虎服务器且未被篡改。

## 行情查询

```typescript
import { HttpClient } from '@tigeropenapi/tigeropen/client/http-client';
import { QuoteClient } from '@tigeropenapi/tigeropen/quote/quote-client';

const httpClient = new HttpClient(config);
const qc = new QuoteClient(httpClient);

// 市场状态
const states = await qc.marketState('US');

// 实时报价
const quotes = await qc.quoteRealTime(['AAPL', 'TSLA']);

// K 线数据
const klines = await qc.kline('AAPL', 'day');

// 分时数据
const timeline = await qc.timeline(['AAPL']);

// 盘口深度
const depth = await qc.quoteDepth('AAPL');

// 期权到期日
const expiry = await qc.optionExpiration('AAPL');

// 期权链
const chain = await qc.optionChain('AAPL', '2024-01-19');

// 期货交易所
const exchanges = await qc.futureExchange();

// 逐笔成交
const ticks = await qc.getTradeTick({ symbols: ['AAPL'] });
// ticks[0].items[i].partCode  — 交易所短名，如 "NYSE"、"NSDQ"
// ticks[0].items[i].partName  — 交易所全名，如 "New York Stock Exchange, LLC (NYSE)"
// ticks[0].items[i].cond      — 已转换的成交条件，如 "US_REGULAR_SALE"，参见下方说明
```

### 逐笔成交 `cond` 字段说明

`trade_tick` 接口和 push 层返回的 `cond` 字段已由 SDK 转换为可读字符串，含义如下：

**美股（US）**

| 字符 | 含义 |
|------|------|
| ` `（空格）| 常规交易（Regular Sale） |
| `B` | 批量交易（Bunched Trade） |
| `C` | 现金交易（Cash Trade） |
| `F` | 跨市场交易（Intermarket Sweep） |
| `G` | 批量卖出（Bunched Sold Trade） |
| `H` | 离价交易（Price Variation Trade） |
| `I` | 碎股交易（Odd Lot Trade） |
| `K` | 纽交所第 127/155 条交易 |
| `L` | 延迟交易（Sold Last） |
| `M` | 中央收市价（Market Center Close Price） |
| `N` | 隔日交易（Next Day Trade） |
| `O` | 中央开盘价交易（Market Center Opening Trade） |
| `P` | 前参考价（Prior Reference Price） |
| `Q` | 中央开盘价（Market Center Open Price） |
| `R` | 卖方（Seller） |
| `T` | 盘前盘后交易（Form T） |
| `U` | 延长交易时段（Extended Trading Hours） |
| `V` | 合单交易（Contingent Trade） |
| `W` | 均价交易（Average Price Trade） |
| `X` | 跨市场交易（Cross Trade） |
| `Z` | 场外售出（Sold Out of Sequence） |
| `4` | 衍生工具定价（Derivatively Priced） |
| `7` | 合单交易（Qualified Contingent Trade） |

**港股（HK）**

| 字符 | 含义 |
|------|------|
| ` `（空格）| 自动对盘（Automatch Normal） |
| `D` | 碎股交易（Odd Lot Trade） |
| `U` | 竞价交易（Auction Trade） |
| `*` | 场外交易（Overseas Trade） |
| `P` | 开市前成交（Late Trade Off Exchange） |
| `M` | 非自动对盘（Non-Direct Off Exchange Trade） |
| `X` | 同券商自动对盘（Direct Off Exchange Trade） |
| `Y` | 同券商非自动对盘（Automatic Internalized） |

如上表所示，`cond` 值因市场（美股/港股）不同而有所区别。

## 交易

```typescript
import { HttpClient } from '@tigeropenapi/tigeropen/client/http-client';
import { TradeClient } from '@tigeropenapi/tigeropen/trade/trade-client';

const httpClient = new HttpClient(config);
const tc = new TradeClient(httpClient, config.account);

// 构建限价单
const order = {
  symbol: 'AAPL',
  secType: 'STK',
  action: 'BUY',
  orderType: 'LMT',
  totalQuantity: 100,
  limitPrice: 150.0,
  timeInForce: 'DAY',
};

// 下单
const result = await tc.placeOrder(order);

// 预览订单（不实际提交）
const preview = await tc.previewOrder(order);

// 改单
await tc.modifyOrder(orderId, { ...order, limitPrice: 155.0 });

// 撤单
await tc.cancelOrder(orderId);

// 查询订单
const orders = await tc.orders();

// 查询持仓
const positions = await tc.positions();

// 查询资产
const assets = await tc.assets();
```

## 资讯查询

SDK 提供两个资讯查询接口，均路由到**主网关**（不走行情域名）：

| 接口 | method | 说明 |
|------|--------|------|
| 个股新闻 | `news_stock_list` | 查询单只股票的资讯列表，按 `pageCount` / `pageSize` 翻页 |
| 市场要闻 | `news_highlight_list` | 查询市场要闻列表，按 `lastId` 游标翻页 |

```typescript
import { createClientConfig } from '@tigeropenapi/tigeropen';
import { NewsClient } from '@tigeropenapi/tigeropen';

const config = createClientConfig();
const nc = NewsClient.fromConfig(config); // 主网关路由

// 个股新闻（单标的）
const page = await nc.getStockNews({ symbol: 'AAPL', lang: 'zh_CN', pageCount: 1, pageSize: 20 });
for (const item of page.items) {
  console.log(item.title, '—', item.url);
}

// 市场要闻（不传 lastId 从最新开始）
const highlights = await nc.getMarketNews({ lang: 'zh_CN' });
// 下一页：把本页最后一条的 id 作为 lastId 传回
const lastId = highlights.items[highlights.items.length - 1]?.id;
const nextPage = await nc.getMarketNews({ lastId });
```

### 个股新闻

参数说明：

| 参数 | 必填 | 说明 |
|------|:----:|------|
| `symbol` | 是 | 股票代码，**仅支持单只**（该接口不支持批量查询） |
| `lang` | 否 | 语言枚举：`zh_CN` / `zh_TW` / `en_US` |
| `pageCount` | 否 | 页码，默认 1，取值 >= 1 |
| `pageSize` | 否 | 每页条数，默认 20，取值 1–50 |

### 市场要闻

参数说明：

| 参数 | 必填 | 说明 |
|------|:----:|------|
| `lang` | 否 | 同上 |
| `lastId` | 否 | 游标。不传从最新开始；下一页传本页 `items` 最后一条的 `id`。这是唯一的翻页方式（该接口无 `pageCount` / `pageSize`） |

### 响应结构

两个接口返回同一 `NewsPage` 结构：

| 字段 | 类型 | 说明 |
|------|------|------|
| `items` | `NewsItem[]` | 当前页资讯列表（空 items 属正常成功返回） |
| `pageCount` | number | 当前页码（要闻接口恒为 1） |
| `pageSize` | number | 每页条数 |
| `totalPage` | number | 总页数 |
| `totalSize` | number | 总条数 |

`NewsItem`：

| 字段 | 类型 | 说明 |
|------|------|------|
| `id` | string | 资讯 ID（同时是要闻 `lastId` 游标的取值来源） |
| `title` | string | 标题 |
| `summary` | string | 摘要 |
| `pubTimestamp` | number | 发布时间戳（秒级） |
| `url` | string | 原文链接 |

## 通用执行

对于 SDK 尚未封装的 API，可直接使用 `HttpClient.execute`：

```typescript
const httpClient = new HttpClient(config);

const resp = await httpClient.execute('market_state', JSON.stringify({ market: 'US' }));
console.log('原始响应:', resp);
```

## 实时推送

推送客户端通过 **TCP + TLS** 连接到老虎推送服务器，使用 varint32 长度前缀 + **Protobuf** 二进制帧格式。支持自动重连和心跳保活。

回调数据类型为 Protobuf 生成的类型（如 `QuoteData`、`OrderStatusData`、`AssetData`、`PositionData`）。

```typescript
import { PushClient } from '@tigeropenapi/tigeropen/push/push-client';
import type { QuoteData } from '@tigeropenapi/tigeropen/push/pb/QuoteData';
import type { OrderStatusData } from '@tigeropenapi/tigeropen/push/pb/OrderStatusData';
import type { AssetData } from '@tigeropenapi/tigeropen/push/pb/AssetData';
import type { PositionData } from '@tigeropenapi/tigeropen/push/pb/PositionData';

const pc = new PushClient(config);

pc.setCallbacks({
  onQuote: (data: QuoteData) => {
    console.log(`行情: ${data.symbol} 价格=${data.latestPrice}`);
  },
  onOrder: (data: OrderStatusData) => {
    console.log(`订单: ${data.symbol} 状态=${data.status}`);
  },
  onAsset: (data: AssetData) => console.log('资产变动'),
  onPosition: (data: PositionData) => console.log('持仓变动'),
  onConnect: () => console.log('已连接'),
  onDisconnect: () => console.log('已断开'),
  onError: (err) => console.error('错误:', err),
});

// 连接（通过 TLS 认证）
await pc.connect();

// 订阅实时行情
pc.subscribeQuote(['AAPL', 'TSLA']);

// 订阅账户事件
pc.subscribeAsset();
pc.subscribeOrder();
pc.subscribePosition();

// 取消订阅
pc.unsubscribeQuote(['TSLA']);

// 断开连接
pc.disconnect();
```

### 可用订阅

| 方法 | 数据类型 | 回调 |
|------|----------|------|
| `subscribeQuote(symbols)` | 股票行情 | `onQuote(QuoteData)` |
| `subscribeTick(symbols)` | 逐笔成交 | `onTick(TradeTickData)` |
| `subscribeDepth(symbols)` | 盘口深度 | `onDepth(QuoteDepthData)` |
| `subscribeOption(symbols)` | 期权行情 | `onOption(QuoteData)` |
| `subscribeFuture(symbols)` | 期货行情 | `onFuture(QuoteData)` |
| `subscribeKline(symbols)` | K 线数据 | `onKline(KlineData)` |
| `subscribeAsset(account?)` | 资产变动 | `onAsset(AssetData)` |
| `subscribeAsset(options)` | 资产变动,`{ account?, assetQuoteType? }` | `onAsset(AssetData)` |
| `subscribePosition(account?)` | 持仓变动 | `onPosition(PositionData)` |
| `subscribePosition(options)` | 持仓变动,`{ account?, assetQuoteType? }` | `onPosition(PositionData)` |
| `subscribeOrder(account?)` | 订单状态 | `onOrder(OrderStatusData)` |
| `subscribeTransaction(account?)` | 成交明细 | `onTransaction(OrderTransactionData)` |

`assetQuoteType` 用于选择推送的资产/持仓行情口径,取值为枚举名
`'ETH'` / `'RTH'` / `'OVERNIGHT'`,不传则用服务端默认值。

```typescript
pc.subscribeAsset({ assetQuoteType: 'OVERNIGHT' });
pc.subscribePosition({ account: 'U1234567', assetQuoteType: 'RTH' });
```

拉取侧 `getPositions` / `getAssets` / `getPrimeAssets` / `getAggregateAssets`
同样接受 `assetQuoteType` 字段(wire 名 `asset_quote_type`)。

## 项目结构

```
openapi-typescript-sdk/
├── src/
│   ├── config/    # 配置管理
│   ├── signer/    # RSA 请求签名
│   ├── client/    # HTTP 客户端
│   ├── model/     # 数据模型和订单辅助函数
│   ├── quote/     # 行情客户端
│   ├── trade/     # 交易客户端（订单、持仓、资产）
│   ├── news/      # 资讯客户端（个股新闻、市场要闻）
│   ├── push/      # TCP+TLS 推送客户端（Protobuf）
│   ├── logger/    # 日志
│   └── index.ts   # 公共导出
├── proto/         # Protobuf 协议定义
├── examples/      # 使用示例
└── tests/         # 单元测试
```

## ESM 和 CommonJS

```typescript
// ESM
import { createClientConfig } from '@tigeropenapi/tigeropen';

// CommonJS
const { createClientConfig } = require('@tigeropenapi/tigeropen');
```

## 参考链接

- [TypeScript SDK 文档](https://docs.itigerup.com/docs/typescript)
- [老虎证券 OpenAPI 文档](https://docs.itigerup.com/docs/)
- [npm 包](https://www.npmjs.com/package/@tigeropenapi/tigeropen)

## 许可证

[MIT License](LICENSE)
