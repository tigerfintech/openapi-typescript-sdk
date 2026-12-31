/**
 * TradeClient unit tests — verify snake_case payloads and typed responses.
 */
import { describe, it, expect, vi, beforeEach } from 'vitest';
import { TradeClient } from '../../src/trade/trade-client';
import type { HttpClient } from '../../src/client/http-client';
import { parseApiResponse, type ApiResponse } from '../../src/client/api-response';
import type { OrderRequest } from '../../src/model/order';
import type {
  OrderCondition,
  ConditionContractInfo,
  ContractRequest,
  OrderCapability,
} from '../../src';
import { TigerError } from '../../src/client/errors';

function createMockHttpClient() {
  return {
    executeRequest: vi.fn(),
    execute: vi.fn(),
  } as unknown as HttpClient;
}

function successResponse(data: unknown): ApiResponse {
  return { code: 0, message: 'success', data, timestamp: 1700000000 };
}

function capturedBiz(mock: HttpClient): Record<string, unknown> {
  const call = vi.mocked(mock.executeRequest).mock.calls[0][0];
  return JSON.parse(call.bizContent);
}

describe('MOO/MOC and conditional orders', () => {
  let mockHttpClient: HttpClient;
  let tc: TradeClient;
  const order: OrderRequest = {
    symbol: 'AAPL', secType: 'STK', action: 'BUY', orderType: 'LMT',
    totalQuantity: 100, limitPrice: 150, timeInForce: 'DAY', outsideRth: false,
  };
  const contractInfo: ConditionContractInfo = {
    secType: 'OPT', symbol: 'MSFT', expiry: '20261218', strike: '100.0000',
    market: 'US', right: 'CALL', contractMajorDescription: '触发合约', contractExtraDescription: '',
  };
  const conditions: OrderCondition[] = [
    { id: 1, type: 'PRICE', value: '100.0000', operator: 'GE', conjunction: 'OR',
      contractId: '9223372036854775807', tradingSessionType: 'PRE_RTH_POST', contractInfo },
    { id: 2, type: 'ASK_PRICE', value: '100.2500', operator: 'LT',
      contractId: '9007199254740993', tradingSessionType: 'OVERNIGHT',
      contractInfo: { ...contractInfo, symbol: 'GOOG', strike: '000100.2500', right: 'PUT' } },
    { id: 2, type: 'BID_PRICE', value: '99.0000', operator: 'NE', conjunction: 'AND',
      contractId: 42, tradingSessionType: 'HK_AUC_CTS', contractInfo: null },
  ];
  const expectedConditions = [
    { id: 1, type: 'PRICE', value: '100.0000', operator: 'GE', conjunction: 'OR',
      contract_id: '9223372036854775807', trading_session_type: 'PRE_RTH_POST' },
    { id: 2, type: 'ASK_PRICE', value: '100.2500', operator: 'LT',
      contract_id: '9007199254740993', trading_session_type: 'OVERNIGHT' },
    { id: 2, type: 'BID_PRICE', value: '99.0000', operator: 'NE', conjunction: 'AND',
      contract_id: 42, trading_session_type: 'HK_AUC_CTS' },
  ];

  beforeEach(() => {
    mockHttpClient = createMockHttpClient();
    tc = new TradeClient(mockHttpClient, 'test_account', 'test_secret');
    vi.mocked(mockHttpClient.executeRequest).mockResolvedValue(successResponse({ id: 123 }));
  });

  it('place_order sends conditions as seven fields with the explicit trigger_count', async () => {
    const request = { ...order, conditions, triggerCount: 3 };
    await tc.placeOrder(request);
    const call = vi.mocked(mockHttpClient.executeRequest).mock.calls[0][0];
    expect(call.method).toBe('place_order');
    expect(JSON.parse(call.bizContent)).toEqual({
      account: 'test_account', secret_key: 'test_secret', symbol: 'AAPL', sec_type: 'STK',
      action: 'BUY', order_type: 'LMT', total_quantity: 100, limit_price: 150,
      time_in_force: 'DAY', outside_rth: false, trigger_count: 3,
      conditions: expectedConditions,
    });
    expect(Object.keys(JSON.parse(call.bizContent).conditions[1]).slice(-2))
      .toEqual(['contract_id', 'trading_session_type']);
    expect(call.bizContent).not.toMatch(/contract_?info/i);
    expect(conditions[0].contractInfo).toEqual(contractInfo);
  });

  it('OCA 子订单的 conditions 同样只上送七个请求字段', async () => {
    await tc.placeOrder({ ...order, ocaOrders: [{ ...order, conditions }] });
    const biz = capturedBiz(mockHttpClient);
    expect((biz.oca_orders as Array<Record<string, unknown>>)[0].conditions).toEqual(expectedConditions);
    expect(JSON.stringify(biz)).not.toMatch(/contract_?info/i);
  });

  it('modify sends explicit conditions and returns the ID receipt', async () => {
    const result = await tc.modifyOrder('28868646234578944', { ...order, conditions });
    const call = vi.mocked(mockHttpClient.executeRequest).mock.calls[0][0];
    expect(call.method).toBe('modify_order');
    expect(capturedBiz(mockHttpClient)).toEqual({
      account: 'test_account', secret_key: 'test_secret', id: '28868646234578944',
      symbol: 'AAPL', sec_type: 'STK', action: 'BUY', order_type: 'LMT', total_quantity: 100,
      limit_price: 150, time_in_force: 'DAY', outside_rth: false,
      conditions: expectedConditions,
    });
    expect(result).toEqual({ id: 123 });
    expect(mockHttpClient.executeRequest).toHaveBeenCalledTimes(1);
  });

  it.each([undefined, null, []])('keeps conditions %s without supplying a default count', async (conditionList) => {
    await tc.placeOrder({ ...order, conditions: conditionList });
    await tc.previewOrder({ ...order, conditions: conditionList });
    await tc.modifyOrder(123, { ...order, conditions: conditionList });
    for (const [call] of vi.mocked(mockHttpClient.executeRequest).mock.calls) {
      const biz = JSON.parse(call.bizContent);
      expect(biz).not.toHaveProperty('trigger_count');
      if (conditionList === undefined) expect(biz).not.toHaveProperty('conditions');
      else expect(biz.conditions).toEqual(conditionList);
    }
  });
});

describe('TradeClient', () => {
  let mockHttpClient: HttpClient;
  let tc: TradeClient;
  const testAccount = 'test_account';

  beforeEach(() => {
    mockHttpClient = createMockHttpClient();
    tc = new TradeClient(mockHttpClient, testAccount);
  });

  it.each(['PRE_RTH', 'RTH_POST', undefined])('place and preview preserve trading session %s', async (session) => {
    vi.mocked(mockHttpClient.executeRequest).mockResolvedValue(successResponse({}));
    for (const account of ['600021175417', '20220101000000001']) {
      tc = new TradeClient(mockHttpClient, account);
      const order: OrderRequest = {
        symbol: 'AAPL', secType: 'OPT', action: 'BUY', orderType: 'LMT', totalQuantity: 1,
        limitPrice: 100, timeInForce: 'DAY', outsideRth: true, tradingSessionType: session,
      };
      for (const method of ['placeOrder', 'previewOrder'] as const) {
        vi.mocked(mockHttpClient.executeRequest).mockClear();
        await tc[method](order);
        const request = vi.mocked(mockHttpClient.executeRequest).mock.calls[0][0];
        expect(request.method).toBe(method === 'placeOrder' ? 'place_order' : 'preview_order');
        const payload = capturedBiz(mockHttpClient);
        expect(payload.account).toBe(account);
        expect(payload.outside_rth).toBe(true);
        if (session === undefined) {
          expect(payload).not.toHaveProperty('trading_session_type');
        } else {
          expect(payload.trading_session_type).toBe(session);
        }
        expect(payload).not.toHaveProperty('tradingSessionType');
      }
    }
  });

  it('getContractV3 sends option parameters and version 3.0 and decodes a single object', async () => {
    const capabilities = [{ orderType: 'LMT', timeInForce: 'DAY', tradingSessionType: 'PRE_RTH_POST' }];
    const contract = { symbol: 'AAPL', secType: 'OPT', strike: 200, orderCapabilities: capabilities };
    vi.mocked(mockHttpClient.executeRequest).mockResolvedValue(successResponse(contract));
    tc = new TradeClient(mockHttpClient, testAccount, 'default-secret');
    const request: ContractRequest = {
      symbol: 'AAPL', secType: 'OPT', currency: 'USD', exchange: 'SMART',
      expiry: '20270115', strike: 200, right: 'CALL', lang: 'en_US',
    };

    const result = await tc.getContractV3(request);

    expect(result).toEqual(contract);
    expect(result?.orderCapabilities).toEqual(capabilities);
    expect(vi.mocked(mockHttpClient.executeRequest).mock.calls[0][0]).toMatchObject({
      method: 'contract', version: '3.0',
    });
    expect(capturedBiz(mockHttpClient)).toEqual({
      account: testAccount, secret_key: 'default-secret', symbol: 'AAPL', sec_type: 'OPT',
      currency: 'USD', exchange: 'SMART', expiry: '20270115', strike: 200, right: 'CALL', lang: 'en_US',
    });
    expect(request).not.toHaveProperty('account');
    expect(request).not.toHaveProperty('secretKey');
  });

  it('getContractV3 preserves explicit account, secret key, and zero strike', async () => {
    vi.mocked(mockHttpClient.executeRequest).mockResolvedValue(successResponse({ symbol: 'AAPL', secType: 'OPT' }));
    tc = new TradeClient(mockHttpClient, testAccount, 'default-secret');
    await tc.getContractV3({
      account: 'other-account', secretKey: 'override-secret', symbol: 'AAPL', secType: 'OPT',
      expiry: '20270115', strike: 0, right: 'PUT',
    });
    expect(capturedBiz(mockHttpClient)).toEqual({
      account: 'other-account', secret_key: 'override-secret', symbol: 'AAPL', sec_type: 'OPT',
      expiry: '20270115', strike: 0, right: 'PUT',
    });
  });

  it('getContractV3 accepts a JSON-encoded single object and omits unset parameters', async () => {
    const contract = { symbol: 'AAPL', secType: 'STK', orderCapabilities: [] };
    vi.mocked(mockHttpClient.executeRequest).mockResolvedValue(successResponse(JSON.stringify(contract)));
    expect(await tc.getContractV3({ symbol: 'AAPL', secType: 'STK', account: '' })).toEqual(contract);
    expect(capturedBiz(mockHttpClient)).toEqual({ account: testAccount, symbol: 'AAPL', sec_type: 'STK' });
  });

  it.each([undefined, null, 'null'])('getContractV3 returns undefined for absent data: %s', async (data) => {
    vi.mocked(mockHttpClient.executeRequest).mockResolvedValue(successResponse(data));
    expect(await tc.getContractV3({ symbol: 'AAPL', secType: 'STK' })).toBeUndefined();
  });

  it('getContractV3 propagates API errors', async () => {
    const error = new TigerError(1200, 'missing option parameters');
    vi.mocked(mockHttpClient.executeRequest).mockRejectedValue(error);
    await expect(tc.getContractV3({ symbol: 'AAPL', secType: 'OPT' })).rejects.toBe(error);
  });

  it('keeps the legacy getContract request and list response compatible', async () => {
    const contract = { symbol: 'AAPL', secType: 'STK' };
    vi.mocked(mockHttpClient.executeRequest).mockResolvedValue(successResponse({ items: [contract] }));
    expect(await tc.getContract('AAPL', 'STK')).toEqual([contract]);
    expect(vi.mocked(mockHttpClient.executeRequest).mock.calls[0][0].version).toBeUndefined();
  });

  it('preserves order capabilities in single and batch contract queries', async () => {
    const capabilities: OrderCapability[] = [
      { orderType: 'LMT', timeInForce: 'DAY', tradingSessionType: 'PRE_RTH_POST' },
      { orderType: 'LMT', timeInForce: 'GTC', tradingSessionType: 'PRE_RTH_POST' },
    ];
    const contract = { symbol: 'AAPL', secType: 'STK', orderCapabilities: capabilities };
    vi.mocked(mockHttpClient.executeRequest)
      .mockResolvedValueOnce(successResponse(contract))
      .mockResolvedValueOnce(successResponse({ items: [contract] }));
    const single = await tc.getContractV3({ symbol: 'AAPL', secType: 'STK' });
    const batch = await tc.getContracts(['AAPL'], 'STK');
    expect(single?.orderCapabilities).toEqual(capabilities);
    expect(batch[0].orderCapabilities).toEqual(capabilities);
    expect(Object.keys(single!.orderCapabilities![0])).toEqual([
      'orderType', 'timeInForce', 'tradingSessionType',
    ]);
  });

  it.each([undefined, null, []])('preserves optional order capabilities: %s', async (capabilities) => {
    const contract = { symbol: 'AAPL', secType: 'STK', ...(capabilities === undefined ? {} : { orderCapabilities: capabilities }) };
    vi.mocked(mockHttpClient.executeRequest)
      .mockResolvedValueOnce(successResponse(contract))
      .mockResolvedValueOnce(successResponse({ items: [contract] }));
    const single = await tc.getContractV3({ symbol: 'AAPL', secType: 'STK' });
    const batch = await tc.getContracts(['AAPL'], 'STK');
    expect(single?.orderCapabilities).toEqual(capabilities);
    expect(batch[0].orderCapabilities).toEqual(capabilities);
  });

  describe('合约查询方法', () => {
    it('getContract 发送 account/symbol/sec_type,解包 items', async () => {
      vi.mocked(mockHttpClient.executeRequest).mockResolvedValue(successResponse({
        items: [{ symbol: 'AAPL', secType: 'STK' }],
      }));
      const result = await tc.getContract('AAPL', 'STK');
      expect(result).toEqual([{ symbol: 'AAPL', secType: 'STK' }]);
      expect(capturedBiz(mockHttpClient)).toEqual({
        account: testAccount, symbol: 'AAPL', sec_type: 'STK',
      });
    });

    it('getContracts 发送 symbols 数组', async () => {
      vi.mocked(mockHttpClient.executeRequest).mockResolvedValue(successResponse({
        items: [{ symbol: 'AAPL' }, { symbol: 'GOOG' }],
      }));
      await tc.getContracts(['AAPL', 'GOOG'], 'STK');
      expect(capturedBiz(mockHttpClient)).toEqual({
        account: testAccount, symbols: ['AAPL', 'GOOG'], sec_type: 'STK',
      });
    });

    it('getQuoteContract 发送 symbols + sec_type + expiry', async () => {
      vi.mocked(mockHttpClient.executeRequest).mockResolvedValue(successResponse({
        items: [{ symbol: 'AAPL', secType: 'OPT' }],
      }));
      await tc.getQuoteContract('AAPL', 'OPT', '20260619');
      expect(capturedBiz(mockHttpClient)).toEqual({
        account: testAccount, symbols: ['AAPL'], sec_type: 'OPT', expiry: '20260619',
      });
    });
  });

  describe('订单操作方法', () => {
    const order: OrderRequest = {
      account: '',
      symbol: 'AAPL',
      secType: 'STK',
      action: 'BUY',
      orderType: 'LMT',
      totalQuantity: 100,
      limitPrice: 150.0,
      timeInForce: 'DAY',
      outsideRth: false,
    };

    it('placeOrder 发送 snake_case 订单,设置 account', async () => {
      vi.mocked(mockHttpClient.executeRequest).mockResolvedValue(successResponse({ id: 12345, order_id: 1 }));
      const result = await tc.placeOrder(order);
      const biz = capturedBiz(mockHttpClient);
      const call = vi.mocked(mockHttpClient.executeRequest).mock.calls[0][0];
      expect(call.method).toBe('place_order');
      expect(biz.account).toBe(testAccount);
      expect(biz.sec_type).toBe('STK');
      expect(biz.order_type).toBe('LMT');
      expect(biz.total_quantity).toBe(100);
      expect(biz.limit_price).toBe(150.0);
      expect(biz.time_in_force).toBe('DAY');
      expect(result?.id).toBe(12345);
    });

    it('previewOrder 发送 preview_order', async () => {
      vi.mocked(mockHttpClient.executeRequest).mockResolvedValue(successResponse({ isPass: true }));
      await tc.previewOrder(order);
      const call = vi.mocked(mockHttpClient.executeRequest).mock.calls[0][0];
      expect(call.method).toBe('preview_order');
      expect(capturedBiz(mockHttpClient).account).toBe(testAccount);
    });

    it('modifyOrder 设置 id 和 account', async () => {
      vi.mocked(mockHttpClient.executeRequest).mockResolvedValue(successResponse({ id: 12345 }));
      await tc.modifyOrder(12345, order);
      const biz = capturedBiz(mockHttpClient);
      expect(biz.id).toBe(12345);
      expect(biz.account).toBe(testAccount);
    });

    it('cancelOrder 发送 account 和 id', async () => {
      vi.mocked(mockHttpClient.executeRequest).mockResolvedValue(successResponse({ id: 12345 }));
      await tc.cancelOrder(12345);
      expect(capturedBiz(mockHttpClient)).toEqual({ account: testAccount, id: 12345 });
    });

    it('placeOrder 新字段 segType/contractLegs 正确序列化为 snake_case', async () => {
      vi.mocked(mockHttpClient.executeRequest).mockResolvedValue(successResponse({ id: 1 }));
      await tc.placeOrder({
        ...order,
        segType: 'CASH',
        expireTime: 1700000000000,
        contractLegs: [{ symbol: 'AAPL', secType: 'OPT', right: 'CALL', ratio: 1 }],
      });
      const biz = capturedBiz(mockHttpClient);
      expect(biz.seg_type).toBe('CASH');
      expect(biz.expire_time).toBe(1700000000000);
      const legs = biz.contract_legs as Record<string, unknown>[];
      expect(legs[0].sec_type).toBe('OPT');
      expect(legs[0].ratio).toBe(1);
    });

    it('placeOrder 把 algoParams 对象序列化成 [{tag,value}] 数组', async () => {
      // Gateway 期望 algo_params 是 tag/value 数组(见 Python SDK 的
      // AlgoParams.to_dict),而不是直接的 object。TradeClient 内部要做这层转换,
      // 用户传自然的 object 就行。
      vi.mocked(mockHttpClient.executeRequest).mockResolvedValue(successResponse({ id: 1 }));
      const now = 1700000000000;
      await tc.placeOrder({
        symbol: 'AAPL', secType: 'STK', action: 'BUY',
        orderType: 'TWAP', totalQuantity: 100,
        algoStrategy: 'TWAP',
        algoParams: {
          startTime: now,
          endTime: now + 3_600_000,
          allowPastEndTime: true,
        },
      });
      const biz = capturedBiz(mockHttpClient);
      const algo = biz.algo_params as Array<{ tag: string; value: unknown }>;
      expect(Array.isArray(algo)).toBe(true);
      expect(algo).toContainEqual({ tag: 'start_time', value: now });
      expect(algo).toContainEqual({ tag: 'end_time', value: now + 3_600_000 });
      expect(algo).toContainEqual({ tag: 'allow_past_end_time', value: true });
      // algoStrategy 保持在顶层
      expect(biz.algo_strategy).toBe('TWAP');
    });

    it('placeOrder 保留已经是数组形式的 algoParams(高级用法)', async () => {
      vi.mocked(mockHttpClient.executeRequest).mockResolvedValue(successResponse({ id: 1 }));
      const raw = [{ tag: 'start_time', value: 123 }];
      await tc.placeOrder({
        symbol: 'AAPL', secType: 'STK', action: 'BUY',
        orderType: 'TWAP', totalQuantity: 100,
        algoParams: raw as unknown as OrderRequest['algoParams'],
      });
      const biz = capturedBiz(mockHttpClient);
      expect(biz.algo_params).toEqual(raw);
    });

    it('placeOrder 过滤 algoParams 里的 undefined/null 值', async () => {
      vi.mocked(mockHttpClient.executeRequest).mockResolvedValue(successResponse({ id: 1 }));
      await tc.placeOrder({
        symbol: 'AAPL', secType: 'STK', action: 'BUY',
        orderType: 'VWAP', totalQuantity: 100,
        algoParams: {
          startTime: 123,
          endTime: undefined,
          participationRate: 0.1,
        },
      });
      const algo = capturedBiz(mockHttpClient).algo_params as Array<{ tag: string; value: unknown }>;
      expect(algo).toHaveLength(2);
      expect(algo.map(e => e.tag).sort()).toEqual(['participation_rate', 'start_time']);
    });
  });

  describe('订单查询方法', () => {
    it('getOrders 解包 items', async () => {
      vi.mocked(mockHttpClient.executeRequest).mockResolvedValue(successResponse({
        items: [{ id: 1, symbol: 'AAPL' }],
      }));
      const result = await tc.getOrders();
      expect(result).toEqual([{ id: 1, symbol: 'AAPL' }]);
      expect(capturedBiz(mockHttpClient)).toEqual({ account: testAccount });
    });

    it('getActiveOrders 解包 items', async () => {
      vi.mocked(mockHttpClient.executeRequest).mockResolvedValue(successResponse({ items: [] }));
      await tc.getActiveOrders();
      expect(capturedBiz(mockHttpClient)).toEqual({ account: testAccount });
    });

    it('getInactiveOrders 解包 items', async () => {
      vi.mocked(mockHttpClient.executeRequest).mockResolvedValue(successResponse({ items: [] }));
      await tc.getInactiveOrders();
      expect(capturedBiz(mockHttpClient)).toEqual({ account: testAccount });
    });

    it('getFilledOrders 发送 start_date/end_date', async () => {
      vi.mocked(mockHttpClient.executeRequest).mockResolvedValue(successResponse({ items: [] }));
      await tc.getFilledOrders({ startDate: 1000000000000, endDate: 2000000000000 });
      expect(capturedBiz(mockHttpClient)).toEqual({
        account: testAccount, start_date: 1000000000000, end_date: 2000000000000,
      });
    });

    it.each([
      { selector: 'id', req: { id: 99 }, wire: { id: 99 },
        data: { id: 99, orderId: 42, symbol: 'AAPL', status: 5 } },
      { selector: 'orderId', req: { orderId: 42 }, wire: { order_id: 42 },
        data: { items: [{ id: 99, orderId: 42, symbol: 'AAPL', status: 5 }] } },
    ])('getOrder 按 $selector 调用 orders 并返回完整订单', async ({ req, wire, data }) => {
      vi.mocked(mockHttpClient.executeRequest).mockImplementation(async (request) =>
        successResponse(request.method === 'orders' ? data : { orderId: 830154375 }),
      );

      const result = await tc.getOrder(req);

      const call = vi.mocked(mockHttpClient.executeRequest).mock.calls[0][0];
      expect(call.method).toBe('orders');
      expect(capturedBiz(mockHttpClient)).toEqual({ account: testAccount, ...wire });
      expect(result).toEqual({ id: 99, orderId: 42, symbol: 'AAPL', status: 'Submitted' });
    });

    it('getOrder 接受单元素数组响应', async () => {
      vi.mocked(mockHttpClient.executeRequest).mockResolvedValue(successResponse([
        { id: 99, orderId: 42, symbol: 'AAPL', status: 6 },
      ]));

      expect(await tc.getOrder({ orderId: 42 })).toEqual({
        id: 99, orderId: 42, symbol: 'AAPL', status: 'Filled',
      });
    });

    it.each(['9007199254740993', '28868646234578945'])(
      'getOrder 保留字符串大整数 ID 并解码 JSON 字符串响应（%s）', async (id) => {
        vi.mocked(mockHttpClient.executeRequest).mockResolvedValue(successResponse(
          '{"id":' + id + ',"orderId":42,"symbol":"AAPL","status":6}',
        ));

        const result = await tc.getOrder({ id });

        expect(capturedBiz(mockHttpClient)).toEqual({ account: testAccount, id });
        expect(result).toEqual({ id, orderId: 42, symbol: 'AAPL', status: 'Filled' });
      },
    );

    it('getOrder 保留原始 HTTP JSON 响应中的 16 位非安全 ID', async () => {
      const id = '9007199254740993';
      vi.mocked(mockHttpClient.executeRequest).mockResolvedValue(parseApiResponse(
        '{"code":0,"message":"success","data":{"id":' + id +
        ',"orderId":42,"status":5},"timestamp":1700000000}',
      ));

      expect(await tc.getOrder({ id })).toEqual({ id, orderId: 42, status: 'Submitted' });
    });

    it.each([null, undefined, {}, [], { items: [] }, { items: null }])('getOrder 查无订单时返回 undefined（%j）', async (data) => {
      vi.mocked(mockHttpClient.executeRequest).mockResolvedValue(successResponse(data));

      expect(await tc.getOrder({ id: 99 })).toBeUndefined();
      const call = vi.mocked(mockHttpClient.executeRequest).mock.calls[0][0];
      expect(call.method).toBe('orders');
    });

    it('getOrder 不从多订单结果中任意选择一笔', async () => {
      vi.mocked(mockHttpClient.executeRequest).mockResolvedValue(successResponse({
        items: [{ id: 99, orderId: 42 }, { id: 100, orderId: 43 }],
      }));

      expect(await tc.getOrder({ orderId: 42 })).toBeUndefined();
    });

    it('getOrder 透传接口错误', async () => {
      vi.mocked(mockHttpClient.executeRequest).mockRejectedValue(new Error('order query failed'));

      await expect(tc.getOrder({ id: 99 })).rejects.toThrow('order query failed');
    });
  });

  describe('持仓和资产查询方法', () => {
    it('getPositions 解包 items', async () => {
      vi.mocked(mockHttpClient.executeRequest).mockResolvedValue(successResponse({
        items: [{ symbol: 'AAPL', position: 100 }],
      }));
      const r = await tc.getPositions();
      expect(r).toEqual([{ symbol: 'AAPL', position: 100 }]);
    });

    it('getAssets 解包 items', async () => {
      vi.mocked(mockHttpClient.executeRequest).mockResolvedValue(successResponse({
        items: [{ netLiquidation: 100000 }],
      }));
      const r = await tc.getAssets();
      expect(r).toEqual([{ netLiquidation: 100000 }]);
    });

    it('getPrimeAssets 返回单个对象', async () => {
      vi.mocked(mockHttpClient.executeRequest).mockResolvedValue(successResponse({
        accountId: 'U1', segments: [],
      }));
      const r = await tc.getPrimeAssets();
      expect(r?.accountId).toBe('U1');
    });

    it('getOrderTransactions 发送 order_id + symbol + sec_type', async () => {
      vi.mocked(mockHttpClient.executeRequest).mockResolvedValue(successResponse({
        items: [{ id: 12345, filledQuantity: 50 }],
      }));
      await tc.getOrderTransactions({ orderId: 12345, symbol: 'AAPL', secType: 'STK' });
      expect(capturedBiz(mockHttpClient)).toEqual({
        account: testAccount, order_id: 12345, symbol: 'AAPL', sec_type: 'STK',
      });
    });
  });

  describe('错误处理', () => {
    it('executeRequest 抛错应向上传播', async () => {
      vi.mocked(mockHttpClient.executeRequest).mockRejectedValue(new Error('network error'));
      await expect(tc.getOrders()).rejects.toThrow('network error');
    });
  });

  describe('fromConfig 静态工厂', () => {
    it('fromConfig 返回 TradeClient 实例', () => {
      const cfg = {
        tigerId: 'test', privateKey: 'pk', account: 'acc', language: 'zh_CN',
        serverUrl: 'https://openapi.tigerfintech.com', quoteServerUrl: 'https://openapi.tigerfintech.com',
        tokenRefreshDuration: 0,
      } as Parameters<typeof TradeClient.fromConfig>[0];
      const client = TradeClient.fromConfig(cfg, 'acc123');
      expect(client).toBeInstanceOf(TradeClient);
    });
  });
});
