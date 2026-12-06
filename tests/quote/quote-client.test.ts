/**
 * QuoteClient unit tests — verify that each method sends the right
 * snake_case payload and parses the typed response.
 */
import { describe, it, expect, expectTypeOf, vi, beforeEach } from 'vitest';
import { QuoteClient, parseOptionIdentifier } from '../../src/quote/quote-client';
import type { HttpClient } from '../../src/client/http-client';
import type { ApiResponse } from '../../src/client/api-response';
import type { KlineItem, TimelineItem } from '../../src/model/quote';

function createMockHttpClient() {
  return {
    executeRequest: vi.fn(),
    execute: vi.fn(),
  } as unknown as HttpClient;
}

function successResponse(data: unknown): ApiResponse {
  return { code: 0, message: 'success', data, timestamp: 1700000000 };
}

/** Parse the bizContent the client sent. */
function capturedBiz(mock: HttpClient): Record<string, unknown> {
  const call = vi.mocked(mock.executeRequest).mock.calls[0][0];
  return JSON.parse(call.bizContent);
}

describe('QuoteClient', () => {
  let mockHttpClient: HttpClient;
  let qc: QuoteClient;

  beforeEach(() => {
    mockHttpClient = createMockHttpClient();
    qc = new QuoteClient(mockHttpClient);
  });

  describe('基础行情方法', () => {
    it('getMarketState 发送 market 参数', async () => {
      const data = [{ market: 'US', marketStatus: 'Trading', status: 'TRADING' }];
      vi.mocked(mockHttpClient.executeRequest).mockResolvedValue(successResponse(data));

      const result = await qc.getMarketState('US');
      expect(result).toEqual(data);
      expect(capturedBiz(mockHttpClient)).toEqual({ market: 'US' });
    });

    it('getRealTimeQuote 发送 symbols 数组', async () => {
      vi.mocked(mockHttpClient.executeRequest).mockResolvedValue(successResponse([{ symbol: 'AAPL', latestPrice: 150.0, amount: 123456.78 }]));
      const result = await qc.getRealTimeQuote({ symbols: ['AAPL', 'GOOG'] });
      expect(capturedBiz(mockHttpClient)).toEqual({ symbols: ['AAPL', 'GOOG'] });
      expect(result[0].amount).toBe(123456.78);
    });

    it('getRealTimeQuote 可选夜盘参数与独立快照', async () => {
      vi.mocked(mockHttpClient.executeRequest).mockResolvedValue(successResponse([{
        symbol: 'AAPL', bidPrice: 150, overnightTrading: {
          latestPrice: 152.5, volume: 0, tradingStatus: 5,
        },
      }]));
      const quote = await qc.getRealTimeQuote({ symbols: ['AAPL'], includeHourTrading: true, includeOvernight: false });
      expect(capturedBiz(mockHttpClient)).toEqual({ symbols: ['AAPL'], include_hour_trading: true, include_overnight: false });
      expect(quote[0].overnightTrading?.volume).toBe(0);
      expect(quote[0].bidPrice).toBe(150);

      vi.mocked(mockHttpClient.executeRequest).mockClear();
      await qc.getRealTimeQuote({ symbols: ['AAPL'], includeOvernight: true });
      expect(capturedBiz(mockHttpClient)).toEqual({ symbols: ['AAPL'], include_overnight: true });

      vi.mocked(mockHttpClient.executeRequest).mockClear();
      await qc.getRealTimeQuote({ symbols: ['AAPL'] });
      expect(capturedBiz(mockHttpClient)).toEqual({ symbols: ['AAPL'] });
    });

    it('getRealTimeQuote crypto 发送 sec_type 并返回 amount', async () => {
      vi.mocked(mockHttpClient.executeRequest).mockResolvedValue(successResponse([{ symbol: 'BTCUSD', latestPrice: 65000, amount: 987654.32 }]));
      const result = await qc.getRealTimeQuote({ symbols: ['BTCUSD'], secType: 'CC' });
      expect(capturedBiz(mockHttpClient)).toEqual({ symbols: ['BTCUSD'], sec_type: 'CC' });
      expect(result[0].amount).toBe(987654.32);
    });

    it('getKline 多 symbol 发送 symbols 数组和 period', async () => {
      const data = [{ symbol: 'BTCUSD', period: 'day', items: [
        { time: 1700000000000, volume: 123, volumeDecimal: 123.456, open: 1, close: 2, high: 3, low: 0.5 },
        { time: 1700000060000, volume: 0, volumeDecimal: null, open: 2, close: 2, high: 2, low: 2 },
        { time: 1700000120000, volume: 0, open: 2, close: 2, high: 2, low: 2 },
      ] }];
      vi.mocked(mockHttpClient.executeRequest).mockResolvedValue(successResponse(data));
      const result = await qc.getKline({ symbols: ['AAPL', 'TSLA'], period: 'day' });
      expect(capturedBiz(mockHttpClient)).toEqual({ symbols: ['AAPL', 'TSLA'], period: 'day' });
      const item: KlineItem = result[0].items[0];
      expectTypeOf(item.volumeDecimal).toEqualTypeOf<number | null | undefined>();
      expect(item.volumeDecimal).toBe(123.456);
      expect(result[0].items[1].volumeDecimal).toBeNull();
      expect(result[0].items[2].volumeDecimal).toBeUndefined();
    });

    it('getTimeline 发送 symbols 数组', async () => {
      vi.mocked(mockHttpClient.executeRequest).mockResolvedValue(successResponse([]));
      await qc.getTimeline(['AAPL']);
      expect(capturedBiz(mockHttpClient)).toEqual({ symbols: ['AAPL'] });
      expect(vi.mocked(mockHttpClient.executeRequest).mock.calls[0][0].version).toBeUndefined();
    });

    it('getTimeline crypto 发送 sec_type、使用 v3 并返回 volumeDecimal', async () => {
      const data = [{
        symbol: 'BTCUSD', period: 'day', preClose: 100,
        intraday: { items: [
          { time: 1700000000000, volume: 12, volumeDecimal: 12.34, price: 101, avgPrice: 100.5 },
          { time: 1700000060000, volume: 0, volumeDecimal: null, price: 101, avgPrice: 100.5 },
          { time: 1700000120000, volume: 0, price: 101, avgPrice: 100.5 },
        ] },
      }];
      vi.mocked(mockHttpClient.executeRequest).mockResolvedValue(successResponse(data));

      const result = await qc.getTimeline({ symbols: ['BTCUSD'], secType: 'CC' });
      const call = vi.mocked(mockHttpClient.executeRequest).mock.calls[0][0];
      expect(JSON.parse(call.bizContent)).toEqual({ symbols: ['BTCUSD'], sec_type: 'CC' });
      expect(call.version).toBe('3.0');
      const item: TimelineItem = result[0].intraday!.items[0];
      expectTypeOf(item.volumeDecimal).toEqualTypeOf<number | null | undefined>();
      expect(item.volumeDecimal).toBe(12.34);
      expect(result[0].intraday!.items[1].volumeDecimal).toBeNull();
      expect(result[0].intraday!.items[2].volumeDecimal).toBeUndefined();
    });

    it('getKlineByPage 透传 crypto sec_type', async () => {
      vi.mocked(mockHttpClient.executeRequest).mockResolvedValue(successResponse([{
        symbol: 'BTCUSD', items: [{ time: 1700000000000, volume: 1, volumeDecimal: 1.25, open: 1, close: 1, high: 1, low: 1 }],
      }]));

      const result = await qc.getKlineByPage({ symbol: 'BTCUSD', secType: 'CC', period: 'day', totalSize: 1 });
      expect(capturedBiz(mockHttpClient)).toMatchObject({ symbols: ['BTCUSD'], sec_type: 'CC', period: 'day' });
      expect(result[0].volumeDecimal).toBe(1.25);
    });

    it('getTradeTick serializes tradeSession as trade_session', async () => {
      vi.mocked(mockHttpClient.executeRequest).mockResolvedValue(successResponse([]));
      await qc.getTradeTick({ symbols: ['AAPL'], tradeSession: 'OverNight' });
      expect(capturedBiz(mockHttpClient)).toEqual({ symbols: ['AAPL'], trade_session: 'OverNight' });
    });

    it('getTradeTick omits trade_session when tradeSession is not passed', async () => {
      vi.mocked(mockHttpClient.executeRequest).mockResolvedValue(successResponse([]));
      await qc.getTradeTick({ symbols: ['AAPL'] });
      const biz = capturedBiz(mockHttpClient);
      expect(biz).toEqual({ symbols: ['AAPL'] });
      expect(biz).not.toHaveProperty('trade_session');
    });

    it('getQuoteDepth 发送 symbols 数组 + market(snake_case)', async () => {
      vi.mocked(mockHttpClient.executeRequest).mockResolvedValue(successResponse([]));
      await qc.getQuoteDepth({ symbols: ['AAPL'], market: 'US' });
      expect(capturedBiz(mockHttpClient)).toEqual({ symbols: ['AAPL'], market: 'US' });
    });
  });

  describe('期权行情方法', () => {
    it('getOptionExpiration 多 symbol 发送 symbols 数组', async () => {
      vi.mocked(mockHttpClient.executeRequest).mockResolvedValue(successResponse([]));
      await qc.getOptionExpiration(['AAPL', 'TSLA']);
      expect(capturedBiz(mockHttpClient)).toEqual({ symbols: ['AAPL', 'TSLA'] });
    });

    it('getOptionChain 多 (symbol,expiry) 对，option_basic 里 expiry 为时间戳', async () => {
      vi.mocked(mockHttpClient.executeRequest).mockResolvedValue(successResponse([]));
      await qc.getOptionChain([['AAPL', '2024-01-19'], ['TSLA', '2024-02-16']]);
      const call = vi.mocked(mockHttpClient.executeRequest).mock.calls[0][0];
      expect(call.method).toBe('option_chain');
      expect(call.version).toBe('3.0');
      const parsed = JSON.parse(call.bizContent);
      expect(parsed.option_basic).toHaveLength(2);
      expect(parsed.option_basic[0].symbol).toBe('AAPL');
      expect(typeof parsed.option_basic[0].expiry).toBe('number');
      expect(parsed.option_basic[1].symbol).toBe('TSLA');
    });

    it('getOptionChain AAPL 2024-01-19 使用 America/New_York 时区，expiry = 1705640400000', async () => {
      vi.mocked(mockHttpClient.executeRequest).mockResolvedValue(successResponse([]));
      await qc.getOptionChain([['AAPL', '2024-01-19']]);
      const parsed = JSON.parse(vi.mocked(mockHttpClient.executeRequest).mock.calls[0][0].bizContent);
      // 2024-01-19 00:00:00 America/New_York = 2024-01-19 05:00:00 UTC = 1705640400000
      expect(parsed.option_basic[0].expiry).toBe(1705640400000);
    });

    it('getOptionChain 可传入显式 timezone 覆盖自动推断', async () => {
      vi.mocked(mockHttpClient.executeRequest).mockResolvedValue(successResponse([]));
      await qc.getOptionChain([['AAPL', '2024-01-19']], 'UTC');
      const parsed = JSON.parse(vi.mocked(mockHttpClient.executeRequest).mock.calls[0][0].bizContent);
      // With explicit UTC, expiry should be UTC midnight
      expect(parsed.option_basic[0].expiry).toBe(Date.UTC(2024, 0, 19));
    });

    it('getOptionChain .HK symbol 自动使用 Asia/Hong_Kong 时区', async () => {
      vi.mocked(mockHttpClient.executeRequest).mockResolvedValue(successResponse([]));
      await qc.getOptionChain([['TCH.HK', '2024-01-19']]);
      const parsed = JSON.parse(vi.mocked(mockHttpClient.executeRequest).mock.calls[0][0].bizContent);
      // 2024-01-19 00:00:00 Asia/Hong_Kong = 2024-01-18 16:00:00 UTC
      expect(parsed.option_basic[0].expiry).toBe(Date.UTC(2024, 0, 18, 16, 0, 0));
    });

    it('getOptionQuote 使用 v2,解析 identifier', async () => {
      vi.mocked(mockHttpClient.executeRequest).mockResolvedValue(successResponse([]));
      await qc.getOptionQuote(['AAPL  240119C00150000']);
      const call = vi.mocked(mockHttpClient.executeRequest).mock.calls[0][0];
      expect(call.method).toBe('option_brief');
      expect(call.version).toBe('2.0');
      const parsed = JSON.parse(call.bizContent);
      expect(parsed.option_basic[0].symbol).toBe('AAPL');
      expect(parsed.option_basic[0].right).toBe('CALL');
      expect(parsed.option_basic[0].strike).toBe(150);
      // 2024-01-19 00:00:00 America/New_York = 1705640400000
      expect(parsed.option_basic[0].expiry).toBe(1705640400000);
    });

    it('getOptionKline 多 identifier，使用 v2，option_query 带 period', async () => {
      vi.mocked(mockHttpClient.executeRequest).mockResolvedValue(successResponse([]));
      await qc.getOptionKline(['AAPL  240119C00150000', 'AAPL  240119P00140000'], 'day', -1, -1);
      const call = vi.mocked(mockHttpClient.executeRequest).mock.calls[0][0];
      expect(call.method).toBe('option_kline');
      expect(call.version).toBe('2.0');
      const parsed = JSON.parse(call.bizContent);
      expect(parsed.option_query).toHaveLength(2);
      expect(parsed.option_query[0].period).toBe('day');
      expect(parsed.option_query[0].begin_time).toBe(-1);
      expect(parsed.option_query[0].end_time).toBe(-1);
      // 2024-01-19 00:00:00 America/New_York = 1705640400000
      expect(parsed.option_query[0].expiry).toBe(1705640400000);
    });
  });

  describe('parseOptionIdentifier 时区处理', () => {
    it('US symbol 默认使用 America/New_York 时区', () => {
      const result = parseOptionIdentifier('AAPL  240119C00150000');
      // 2024-01-19 00:00:00 America/New_York = 2024-01-19 05:00:00 UTC = 1705640400000
      expect(result.expiryMs).toBe(1705640400000);
    });

    it('.HK symbol 默认使用 Asia/Hong_Kong 时区', () => {
      const result = parseOptionIdentifier('TCH.HK  240119C00150000');
      // 2024-01-19 00:00:00 Asia/Hong_Kong = 2024-01-18 16:00:00 UTC
      expect(result.expiryMs).toBe(Date.UTC(2024, 0, 18, 16, 0, 0));
    });

    it('显式传入 UTC timezone', () => {
      const result = parseOptionIdentifier('AAPL  240119C00150000', 'UTC');
      expect(result.expiryMs).toBe(Date.UTC(2024, 0, 19));
    });

    it('解析 strike 和 right 正确', () => {
      const result = parseOptionIdentifier('AAPL  240119C00150000');
      expect(result.symbol).toBe('AAPL');
      expect(result.right).toBe('CALL');
      expect(result.strike).toBe(150);
    });

    it('解析 PUT 正确', () => {
      const result = parseOptionIdentifier('AAPL  240119P00140000');
      expect(result.right).toBe('PUT');
      expect(result.strike).toBe(140);
    });
  });

  describe('期货行情方法', () => {
    it('getFutureExchange 发送 sec_type', async () => {
      vi.mocked(mockHttpClient.executeRequest).mockResolvedValue(successResponse([]));
      await qc.getFutureExchange();
      expect(capturedBiz(mockHttpClient)).toEqual({ sec_type: 'FUT' });
    });

    it('getFutureContracts 使用 future_contract_by_exchange_code + exchange_code', async () => {
      vi.mocked(mockHttpClient.executeRequest).mockResolvedValue(successResponse([]));
      await qc.getFutureContracts('CME');
      const call = vi.mocked(mockHttpClient.executeRequest).mock.calls[0][0];
      expect(call.method).toBe('future_contract_by_exchange_code');
      expect(JSON.parse(call.bizContent)).toEqual({ exchange_code: 'CME' });
    });

    it('getFutureRealTimeQuote 发送 contract_codes', async () => {
      vi.mocked(mockHttpClient.executeRequest).mockResolvedValue(successResponse([]));
      await qc.getFutureRealTimeQuote({ contractCodes: ['ES2403'] });
      const call = vi.mocked(mockHttpClient.executeRequest).mock.calls[0][0];
      expect(call.method).toBe('future_real_time_quote');
      expect(JSON.parse(call.bizContent)).toEqual({ contract_codes: ['ES2403'] });
    });

    it('getFutureKline 发送 contract_codes + begin_time + end_time', async () => {
      vi.mocked(mockHttpClient.executeRequest).mockResolvedValue(successResponse([]));
      await qc.getFutureKline({ contractCodes: ['ES2403'], period: 'day', beginTime: -1, endTime: -1 });
      expect(capturedBiz(mockHttpClient)).toEqual({
        contract_codes: ['ES2403'], period: 'day', begin_time: -1, end_time: -1,
      });
    });
  });

  describe('基本面和资金流向方法', () => {
    it('getFinancialDaily 发送完整 Request', async () => {
      vi.mocked(mockHttpClient.executeRequest).mockResolvedValue(successResponse([]));
      await qc.getFinancialDaily({
        symbols: ['AAPL'], market: 'US', fields: ['shares_outstanding'],
        beginDate: '2024-01-01', endDate: '2024-01-31',
      });
      expect(capturedBiz(mockHttpClient)).toEqual({
        symbols: ['AAPL'], market: 'US', fields: ['shares_outstanding'],
        begin_date: '2024-01-01', end_date: '2024-01-31',
      });
    });

    it('getFinancialReport 发送完整 Request', async () => {
      vi.mocked(mockHttpClient.executeRequest).mockResolvedValue(successResponse([]));
      await qc.getFinancialReport({
        symbols: ['AAPL'], market: 'US', fields: ['total_revenue'], periodType: 'Annual',
      });
      expect(capturedBiz(mockHttpClient)).toEqual({
        symbols: ['AAPL'], market: 'US', fields: ['total_revenue'], period_type: 'Annual',
      });
    });

    it('getCorporateAction 扁平化返回,发送完整 Request', async () => {
      vi.mocked(mockHttpClient.executeRequest).mockResolvedValue(successResponse({
        AAPL: [{ symbol: 'AAPL', actionType: 'DIVIDEND' }],
      }));
      const rows = await qc.getCorporateAction({
        symbols: ['AAPL'], market: 'US', actionType: 'DIVIDEND',
        beginDate: '2024-01-01', endDate: '2024-12-31',
      });
      expect(rows).toEqual([{ symbol: 'AAPL', actionType: 'DIVIDEND' }]);
      expect(capturedBiz(mockHttpClient)).toEqual({
        symbols: ['AAPL'], market: 'US', action_type: 'DIVIDEND',
        begin_date: '2024-01-01', end_date: '2024-12-31',
      });
    });

    it('getCorporateSymbolChange 强制 action_type=symbol_change 并返回 oldSymbol/newSymbol', async () => {
      vi.mocked(mockHttpClient.executeRequest).mockResolvedValue(successResponse({
        META: [{ symbol: 'META', actionType: 'symbol_change', oldSymbol: 'FB', newSymbol: 'META', executeDate: '2022-06-09', market: 'US' }],
      }));
      const rows = await qc.getCorporateSymbolChange({ symbols: ['META'], market: 'US' });
      expect(rows).toHaveLength(1);
      expect(rows[0].oldSymbol).toBe('FB');
      expect(rows[0].newSymbol).toBe('META');
      expect(capturedBiz(mockHttpClient)).toMatchObject({ action_type: 'symbol_change' });
    });

    it('getCorporateDelisting 强制 action_type=delisting 并返回 reason', async () => {
      vi.mocked(mockHttpClient.executeRequest).mockResolvedValue(successResponse({
        TWTR: [{ symbol: 'TWTR', actionType: 'delisting', announcedDate: '2022-10-27', reason: 'acquired', executeDate: '2022-10-28', market: 'US' }],
      }));
      const rows = await qc.getCorporateDelisting({ symbols: ['TWTR'], market: 'US' });
      expect(rows).toHaveLength(1);
      expect(rows[0].reason).toBe('acquired');
      expect(capturedBiz(mockHttpClient)).toMatchObject({ action_type: 'delisting' });
    });

    it('getCorporateIPO 强制 action_type=ipo 并返回 IPO 字段', async () => {
      vi.mocked(mockHttpClient.executeRequest).mockResolvedValue(successResponse({
        RIVN: [{
          symbol: 'RIVN', actionType: 'ipo', ipoName: 'Rivian Automotive',
          listingDate: '2021-11-10', listingPrice: 78.0, sharesOutstanding: 864000000,
          sharesFloat: 153000000, offerAmount: 11932000000, priceRange: '72-74',
          currency: 'USD', minPurchaseQuantity: 1, leverageRatio: 1.0,
        }],
      }));
      const rows = await qc.getCorporateIPO({ symbols: ['RIVN'], market: 'US' });
      expect(rows).toHaveLength(1);
      expect(rows[0].ipoName).toBe('Rivian Automotive');
      expect(rows[0].listingPrice).toBe(78.0);
      expect(capturedBiz(mockHttpClient)).toMatchObject({ action_type: 'ipo' });
    });

    it('getCapitalFlow 发送 symbol/market/period', async () => {
      vi.mocked(mockHttpClient.executeRequest).mockResolvedValue(successResponse({ symbol: 'AAPL', period: 'day', items: [] }));
      await qc.getCapitalFlow('AAPL', 'US', 'day');
      expect(capturedBiz(mockHttpClient)).toEqual({ symbol: 'AAPL', market: 'US', period: 'day' });
    });

    it('getCapitalDistribution 发送 symbol/market', async () => {
      vi.mocked(mockHttpClient.executeRequest).mockResolvedValue(successResponse({ symbol: 'AAPL', netInflow: 0, inAll: 0, inBig: 0, inMid: 0, inSmall: 0, outAll: 0, outBig: 0, outMid: 0, outSmall: 0 }));
      await qc.getCapitalDistribution('AAPL', 'US');
      expect(capturedBiz(mockHttpClient)).toEqual({ symbol: 'AAPL', market: 'US' });
    });
  });

  describe('选股器和行情权限方法', () => {
    it('marketScanner 使用 Request 结构', async () => {
      vi.mocked(mockHttpClient.executeRequest).mockResolvedValue(successResponse({
        page: 0, totalPage: 1, totalCount: 1, pageSize: 10, items: [],
      }));
      await qc.marketScanner({ market: 'US', page: 0, pageSize: 10 });
      expect(capturedBiz(mockHttpClient)).toEqual({ market: 'US', page: 0, page_size: 10 });
    });

    it('grabQuotePermission 无参数', async () => {
      vi.mocked(mockHttpClient.executeRequest).mockResolvedValue(successResponse([{ name: 'usStockQuote', expireAt: 1700000000 }]));
      await qc.grabQuotePermission();
      const call = vi.mocked(mockHttpClient.executeRequest).mock.calls[0][0];
      expect(call.bizContent).toBe('{}');
    });
  });

  describe('错误处理', () => {
    it('executeRequest 抛错应向上传播', async () => {
      vi.mocked(mockHttpClient.executeRequest).mockRejectedValue(new Error('network error'));
      await expect(qc.getMarketState('US')).rejects.toThrow('network error');
    });
  });

  describe('fromConfig 静态工厂', () => {
    it('fromConfig 返回 QuoteClient 实例', () => {
      const cfg = {
        tigerId: 'test', privateKey: 'pk', account: 'acc', language: 'zh_CN',
        serverUrl: 'https://openapi.tigerfintech.com', quoteServerUrl: 'https://openapi.tigerfintech.com',
        tokenRefreshDuration: 0,
      } as Parameters<typeof QuoteClient.fromConfig>[0];
      const client = QuoteClient.fromConfig(cfg);
      expect(client).toBeInstanceOf(QuoteClient);
    });
  });

  describe('getOptionChain filter+greek (java-parity)', () => {
    it('returnGreekValue=true 发送 return_greek_value 字段', async () => {
      vi.mocked(mockHttpClient.executeRequest).mockResolvedValue(successResponse([]));
      await qc.getOptionChain([['AAPL', '2024-01-19']], undefined, true);
      expect(capturedBiz(mockHttpClient).return_greek_value).toBe(true);
    });

    it('optionFilter.inTheMoney 序列化为 in_the_money', async () => {
      vi.mocked(mockHttpClient.executeRequest).mockResolvedValue(successResponse([]));
      await qc.getOptionChain([['AAPL', '2024-01-19']], undefined, undefined, { inTheMoney: false });
      const biz = capturedBiz(mockHttpClient);
      expect((biz.option_filter as Record<string, unknown>).in_the_money).toBe(false);
    });

    it('optionFilter Range 字段序列化为 {min,max} 嵌套对象', async () => {
      vi.mocked(mockHttpClient.executeRequest).mockResolvedValue(successResponse([]));
      await qc.getOptionChain([['AAPL', '2024-01-19']], undefined, true, {
        impliedVolatility: { min: 0.1, max: 0.5 },
        greeks: { delta: { min: 0.0, max: 0.6 } },
      });
      const biz = capturedBiz(mockHttpClient);
      const filter = biz.option_filter as Record<string, unknown>;
      expect(filter.implied_volatility).toEqual({ min: 0.1, max: 0.5 });
      expect((filter.greeks as Record<string, unknown>).delta).toEqual({ min: 0.0, max: 0.6 });
    });

    it('无 filter/greek 时不发送多余字段', async () => {
      vi.mocked(mockHttpClient.executeRequest).mockResolvedValue(successResponse([]));
      await qc.getOptionChain([['AAPL', '2024-01-19']]);
      const biz = capturedBiz(mockHttpClient);
      expect(biz.return_greek_value).toBeUndefined();
      expect(biz.option_filter).toBeUndefined();
    });

    it('returnGreekValue=false 时显式发送 return_greek_value: false', async () => {
      vi.mocked(mockHttpClient.executeRequest).mockResolvedValue(successResponse([]));
      await qc.getOptionChain([['AAPL', '2024-01-19']], undefined, false);
      expect(capturedBiz(mockHttpClient).return_greek_value).toBe(false);
    });
  });

  describe('getOptionKline limit/sortDir (java-parity)', () => {
    it('limit>0 时每个 entry 包含 limit 字段', async () => {
      vi.mocked(mockHttpClient.executeRequest).mockResolvedValue(successResponse([]));
      await qc.getOptionKline(['AAPL  240119C00150000'], 'day', -1, -1, undefined, 20);
      const biz = capturedBiz(mockHttpClient);
      expect((biz.option_query as Record<string, unknown>[])[0].limit).toBe(20);
    });

    it('sortDir 非空时发送 sort_dir', async () => {
      vi.mocked(mockHttpClient.executeRequest).mockResolvedValue(successResponse([]));
      await qc.getOptionKline(['AAPL  240119C00150000'], 'day', -1, -1, undefined, 0, 'desc');
      const biz = capturedBiz(mockHttpClient);
      expect((biz.option_query as Record<string, unknown>[])[0].sort_dir).toBe('desc');
    });

    it('limit=0 时不发送 limit 字段', async () => {
      vi.mocked(mockHttpClient.executeRequest).mockResolvedValue(successResponse([]));
      await qc.getOptionKline(['AAPL  240119C00150000'], 'day', -1, -1);
      const biz = capturedBiz(mockHttpClient);
      expect((biz.option_query as Record<string, unknown>[])[0].limit).toBeUndefined();
      expect((biz.option_query as Record<string, unknown>[])[0].sort_dir).toBeUndefined();
    });
  });
});
