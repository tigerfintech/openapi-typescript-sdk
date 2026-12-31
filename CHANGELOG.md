# Changelog

All notable changes to this project will be documented in this file.

The format is based on [Keep a Changelog](https://keepachangelog.com/en/1.1.0/),
and this project adheres to [Semantic Versioning](https://semver.org/spec/v2.0.0.html).

## [0.6.0] - 2026-12-31

### New

- 支持条件订单的创建、预览和改单，并提供可从 SDK 根入口导入的条件类型、比较运算符和组合关系枚举。触发次数可在创建和创建预览时显式指定，改单不支持修改触发次数。
- 订单查询返回条件详情，订单列表支持按是否为条件单筛选，合约查询可查看条件单支持情况。
- 新增开盘市价单 `mooOrder` 和收盘市价单 `mocOrder`，支持下单和预览，默认使用常规交易时段。适用于符合条件的美股 STK / FCN 订单，受交易时段限制，模拟盘不支持。

## [0.5.11] - 2026-12-06

### New

- `getRealTimeQuote` 支持通过可选 `includeOvernight` 获取美股夜盘实时行情，结果新增可选的 `overnightTrading` 快照。

## [0.5.10] - 2026-12-01

### New

- `OrderTransactionsRequest` 新增 `sinceDate` / `toDate`（`yyyyMMdd`）日期过滤。

### Deprecated

- `OrderTransactionsRequest` 的 `startDate` / `endDate` 标记为废弃，后续版本将删除，请改用 `sinceDate` / `toDate`。

## [0.5.9] - 2026-11-26

### New

- 合约查询新增订单能力信息，可查看支持的订单类型、订单有效期和交易时段组合。
- 新增 `getContractV3`，支持查询单个交易合约及期权订单能力。
- `OrderRequest.tradingSessionType` 支持综合/模拟账号交易时段字符串参数，下单及 preview 可传 `PRE_RTH`、`RTH_POST`；未设置时不发送该字段。

## [0.5.8] - 2026-11-11

### New
- 美股期权快照和期权链子项新增累计成交量、累计成交额及 GTH/CURB 延长时段行情。
- Protobuf 期权回调通过既有字段提供 GTH/CURB 价格和当前时段成交量、成交额，以 PreMarket/AfterHours 标识时段，累计量额独立返回。移除未发布的嵌套推送对象，HTTP 快照及期权链中的对应对象保留。
- 期权分钟 K 线查询支持通过可选参数 with_hour_trading 包含 GTH/CURB 数据；原有调用继续使用服务端默认行为。
- 新增资讯查询客户端 `NewsClient`：`getStockNews` 按单只标的查询股票新闻，支持页码分页；`getMarketNews` 查询市场要闻，支持 `lastId` 游标分页。

### 修复
- `getOrder` 改为通过 `orders` 查询订单，避免调用 `order_no` 生成新订单号（#19）。
- `GetOrderRequest.id` 支持字符串形式的订单 ID，保留 int64 大整数精度。
- 单笔订单查询兼容订单对象和仅包含一笔订单的集合响应。
- API 响应解析将超出安全整数范围的 16 位整型 ID 保留为字符串，避免舍入导致的精度损失。

## [0.5.7] - 2026-11-09

### New
- 资产与持仓查询新增 `assetQuoteType` 字段（`ETH` / `RTH` / `OVERNIGHT`），可按夜盘口径估值，wire 字段名 `asset_quote_type`。
- 推送订阅新增资产行情口径：`subscribeAsset({ assetQuoteType })` / `subscribePosition({ assetQuoteType })`，仅对资产、持仓两类订阅生效，自动重连时按原口径恢复订阅。
- `buildSubscribeMessage` 支持构造带 `Subscribe.assetQuoteType`（字段号 5）的订阅报文。

### 修复
- 修复 HTTP User-Agent 和推送握手上报过期 SDK 版本号的问题，现在与安装版本一致。
- ESM 构建产物新增模块类型标记，修复 Node.js 16/18 等环境中 `import` SDK 报 `Unexpected token 'export'` 的问题；`build:esm` 同步修复相对导入的 `.js` 扩展名。

### 兼容性
- 原有 `subscribeAsset()` / `subscribePosition()` 无参调用方式不变；不传口径时报文字节与此前一致。

## [0.5.6] - 2026-08-27

### Added
- `Brief.amount` realtime quote field for stock and crypto trading amount.

## [0.5.5] - 2026-08-19

### Breaking

- `Callbacks.onTick` now delivers decoded trade tick data instead of raw protobuf. Update handlers to read the new `PushTick` shape.
- `FundDetailsRequest.startDate` / `endDate` now take a date string instead of a numeric timestamp. Update callers to pass `yyyy-MM-dd` strings instead of epoch ms.

### Added
- Crypto K-line and timeline items now expose fractional volume through `volumeDecimal`.
- `getTimeline({ symbols, secType: 'CC' })` supports crypto timelines through API v3 while retaining the existing `getTimeline(symbols)` call.
- `getKlineByPage` now accepts and forwards `secType`.
- `OptionLeg` now includes mark price and mid price data.
- `TradeTickRequest` supports the optional `tradeSession` field
- `PushTick.cond` field: raw single-character trade condition codes converted to readable strings (e.g. `US_REGULAR_SALE`, `HK_AUTOMATCH_NORMAL`)

### Fixed
- Corrected `QuoteOvernight` fields to match the service response
- Routed full-tick push payloads to `onFullTick` without changing normal `onTick` dispatch

## [0.5.4] - 2026-07-24

### Added
- `TradeClient` / `QuoteClient`：新增 `queryToken()` / `refreshToken()` / `startTokenAutoRefresh()` 方法，无需直接操作 `HttpClient`
- 订单工具函数：新增 `marketOrderByAmount`、`limitOrderByAmount`、`trailOrderByPrice`、`limitOrderWithLegs`、`comboOrder`、`ocaOrder`、`contractLeg`
- `icebergOrder` 合并可选参数（原 `icebergOrderFull` 废弃，参数后移为可选）
- `OrderRequest` supports specifying cash amount and combo order type.

### Fixed
- token 文件（`tiger_openapi_token.properties`）与 config 文件同目录自动加载，不再依赖当前工作目录

### Changed
- `SANDBOX_TIGER_PUBLIC_KEY` 导出，支持非生产环境公钥配置

## [0.5.3] - 2026-07-23

### Added
- `getCorporateSymbolChange` / `getCorporateDelisting` / `getCorporateIPO` — 企业行为查询（代码变更、退市、新股上市）
- `CorporateActionType`：新增 `SymbolChange`、`Delisting`、`IPO`
- `SANDBOX_TIGER_PUBLIC_KEY`：导出非生产环境公钥常量
- `TIGEROPEN_TIGER_PUBLIC_KEY` / `TIGEROPEN_SERVER_URL` / `TIGEROPEN_QUOTE_SERVER_URL` 环境变量支持，可覆盖 properties 文件默认值
- 所有交易 Request 类型新增可选 `secretKey` 字段，支持逐接口覆盖

### Changed
- `TradeClient`：`ClientConfig.secretKey` 自动注入所有交易请求（机构账号），per-call `secretKey` 可覆盖

## [0.5.2] - 2026-07-22

### Fixed
- 修复大整数订单 ID（int64）精度丢失问题，以字符串形式保留完整精度
- 修复 properties 配置文件续行（`\`）解析

## [0.5.1] - 2026-07-13

### Fixed
- `getOrder` 参数错误修正

### Added
- `getOptionChain` — 支持按 Greeks、价内外、IV、持仓量过滤期权链
- `getOptionKline` — 支持限制返回条数和排序方向
- `OrderRequest` — 补齐多项下单参数，支持批量分配、虚拟单、盈亏止盈止损单和多腿期权组合下单
- `ContractLegRequest`：多腿期权子腿类型（MLEG）

## [0.4.9] - 2026-07-09

### Breaking Changes
- `getOptionKline` 新增必填参数 `beginTime` 和 `endTime`（ms 时间戳，传 `-1` 为服务端默认值）

### Added
- `getOptionExpiration` 新增可选 `market` 参数
- `getOptionChain` / `getOptionQuote` / `getOptionKline` 新增可选 `timezone` 参数

### Fixed
- 期权到期日时区错误（UTC → 本地午夜时间戳）

## [0.4.8] - 2026-07-07

### Breaking Changes
- 行情接口多 symbol 支持：`getKline` / `getOptionExpiration` / `getOptionChain` / `getOptionKline` 参数由单 symbol 改为数组
- `getKline` / `getKlineByPage` / `getFutureKline` / `getFutureKlineByPage` 改为 Request 对象签名
- 删除 `getOptionBars`（重复方法，统一用 `getOptionKline`）
- 删除 `getBars` / `getFutureBars` 及对应 Request 类型

### Added
- `QuoteClient.fromConfig(config)` / `TradeClient.fromConfig(config, account, secretKey?)` 工厂方法

### Deprecated
- `getBrief` → `getRealTimeQuote`
- `getOptionBrief` → `getOptionQuote`
- `getStockDelayBriefs` → `getDelayedQuote`
- `getWarrantBriefs` → `getWarrantQuote`

## [0.4.7] - 2026-07-03

### Fixed
- `createClientConfig` 未读取 `secret_key`，机构账号交易接口报 `access forbidden`

## [0.4.6] - 2026-06-24

### Added
- 冰山单辅助函数 `icebergOrder()`
- `IcebergPriceType` 枚举
- `Order` 类型补充冰山单字段

## [0.4.5] - 2026-06-09

### Fixed
- `index.ts` 补全公共导出（`TradeClient` / `QuoteClient` 等之前无法直接 import）
- ESM 构建缺少 `.js` 扩展名导致 Node.js ESM 项目报 `ERR_MODULE_NOT_FOUND`

## [0.4.4] - 2026-06-09

### Added
- 期权行权 5 个接口：`checkOptionExercise` / `getOptionExercisePositions` / `submitOptionExercise` / `getOptionExerciseRecords` / `cancelOptionExercise`
- 对应 Request / Result 类型

## [0.4.3] - 2026-05-25

### Added
- Token 自动刷新：`TokenManager`、`tokenLoader` / `tokenWriter` 回调、`TIGEROPEN_TOKEN_FILE` 环境变量
- `HttpClient.close()` / `queryToken()` / `refreshToken()` / `startTokenAutoRefresh()`
- Push `accountSubs` 改为 `Map`，重连后自动恢复订阅

### Fixed
- `Transaction.transactedAt` 类型修正（`number` → `string`），补充 `accountId` / `filledPrice` 等字段
- 请求时间戳改为本地时间格式，修复部分请求签名校验失败的问题
- 嵌套对象 key 转换修复（`orderLegs` / `algoParams` 等）
- Token 加载优先级修正：`TIGEROPEN_TOKEN` env > `tokenLoader` > token 文件

## [0.4.2] - 2026-05-12

### Fixed
- `FundingHistoryItem` 字段修正（对照服务端实际响应重写）

## [0.4.1] - 2026-05-12

### Fixed
- `getFutureTradeTicks` 响应解包修正
- `SegmentFundHistoryItem` / `SegmentFundAvailableItem` 字段名修正
- `getFundingHistory` 响应解析修正（服务端返回裸 list）
- 响应签名验证：无 sign 字段时跳过
- API 业务错误不再触发重试
- 添加 `Connection: close` header

### Added
- `propertiesFilePath` 支持传目录路径

## [0.4.0] - 2026-05-08

与 Python / Java / Go SDK 100% API 覆盖，新增约 65 个方法，重构 12 个方法签名。

### Breaking Changes
- `OrderStatus` 枚举对齐 Java SDK：移除 `PendingNew` / `PartiallyFilled`，新增 `PendingSubmit`。请改用 `PendingSubmit` 替换原有的 `PendingNew` / `PartiallyFilled` 判断逻辑
- 8 个 Trade 方法改为 Request 对象签名：`getOrders` / `getActiveOrders` / `getInactiveOrders` / `getFilledOrders` / `getOrderTransactions` / `getPositions` / `getAssets` / `getPrimeAssets`。请将原有的位置参数调用改为传入对应的 Request 对象
- 4 个 Quote 方法改为 Request 对象签名：`getBrief` / `getQuoteDepth` / `getTradeTick` / `getFutureRealTimeQuote`。请将原有的位置参数调用改为传入对应的 Request 对象

### Added
- Trade：`getOrder` / `getManagedAccounts` / `getDerivativeContracts` / `getAnalyticsAsset` / `getAggregateAssets` / `getEstimateTradableQuantity` / `placeForexOrder` / 资金调拨 4 个 / `getFundDetails` / `getFundingHistory` / `transferPosition` / 转股记录 3 个
- Quote：新增 47 个方法（股票/期权/期货/基金/窝轮/行业/公司行动/财务/日历）
- Push：`subscribeStockTop` / `subscribeOptionTop` / `subscribeCc` / `subscribeMarket` 及对应取消订阅方法
- 枚举：`OrderSortBy` / `SegmentType` / `CorporateActionType` / `IndustryLevel` / `SortDirection` / `OptionAnalysisPeriod` / `FinancialReportPeriod`
- `orderStatusCode()` 工具函数

### Fixed
- Cc 类型行情推送不再被错误路由到其他回调
- `Order.status` 整数自动转字符串
- `getFutureRealTimeQuote` 参数修正

## [0.3.1] - 2026-05-07

### Added
- `OrderStatusData` push message 新增 `updateTime` / `latestTime` 字段

## [0.3.0] - 2026-05-06

### Breaking Changes
- 所有 `QuoteClient` / `TradeClient` 方法改为强类型响应，不再返回裸 `ApiResponse`。请改用返回值上的强类型字段访问数据，不再需要手动解析 `ApiResponse`
- 请求参数统一使用 camelCase 命名，无需手动转换为 snake_case
- `Order` 拆分为 `Order`（响应）和 `OrderRequest`（下单/改单/预览）。下单、改单、预览调用请改用 `OrderRequest` 构造参数，响应结果类型仍为 `Order`
- 多个方法签名修正以匹配服务端契约，请对照最新方法签名更新调用代码

### Added
- 30+ Quote 响应类型 / 5 个 Request 类型
- Trade 响应类型：`Asset` / `PrimeAsset` / `PreviewResult` / `PlaceOrderResult` / `Transaction` 等
- `examples/quote-example.ts` / `examples/trade-example.ts`

### Fixed
- 双重编码 JSON payload 解析
- `parseOptionIdentifier` 返回类型修正

## [0.2.0] - 2026-04-30

- 重试策略、protobuf push 客户端、初始 trade/quote 接口

## [0.1.0] - 2026-04-01

- 初始版本
