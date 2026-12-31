/**
 * API 请求构造测试
 *
 * 包含 Property 11（API 请求构造正确性）的属性测试。
 */
import { describe, it, expect } from 'vitest';
import fc from 'fast-check';
import { createApiRequest } from '../../src/client/api-request';

/**
 * Feature: multi-language-sdks, Property 11: API 请求构造正确性
 *
 * 对于任意有效的业务参数和 API 方法名，构造的请求对象应包含正确的 method 字段，
 * 且 biz_content 字段为业务参数的 JSON 序列化结果。
 *
 * **Validates: Requirements 4.1-4.12, 5.1-5.12**
 */
describe('Property 11: API 请求构造正确性', () => {
  it('请求对象包含正确的 method 和 biz_content', () => {
    fc.assert(
      fc.property(
        fc.string({ minLength: 1, maxLength: 30 }),
        // Keys must be snake_case-friendly (lowercase + underscore) so the
        // client's camelCase -> snake_case conversion is a no-op.
        fc.dictionary(
          fc.string({ minLength: 1, maxLength: 10 })
            .filter((s) => /^[a-z_][a-z0-9_]*$/.test(s))
            .filter((s) => s !== '__proto__' && s !== 'constructor' && s !== 'prototype'),
          fc.oneof(fc.string({ maxLength: 20 }), fc.integer(), fc.boolean()),
          { minKeys: 0, maxKeys: 5 },
        ),
        (method, bizParams) => {
          const request = createApiRequest(method, bizParams);
          expect(request.method).toBe(method);
          const parsed = JSON.parse(request.bizContent);
          expect(parsed).toEqual(bizParams);
        },
      ),
      { numRuns: 100 },
    );
  });

  it('字符串类型 bizParams 直接作为 bizContent', () => {
    const request = createApiRequest('market_state', '{"market":"US"}');
    expect(request.method).toBe('market_state');
    expect(request.bizContent).toBe('{"market":"US"}');
  });

  it('null/undefined bizParams 生成空对象 JSON', () => {
    const request = createApiRequest('market_state', null);
    expect(request.bizContent).toBe('{}');

    const request2 = createApiRequest('market_state', undefined);
    expect(request2.bizContent).toBe('{}');
  });

  it('对象类型 bizParams 序列化为 JSON', () => {
    const params = { market: 'US', symbols: ['AAPL', 'GOOG'] };
    const request = createApiRequest('brief', params);
    expect(request.method).toBe('brief');
    expect(JSON.parse(request.bizContent)).toEqual(params);
  });
});

// --- parseApiResponse int64 precision + UnmarshalData 测试 ---
import { parseApiResponse, unmarshalData } from '../../src/client/api-response';

describe('fix/bug-fixes: parseApiResponse int64 precision', () => {
  it('int64 订单 ID 在 parseApiResponse 后不丢失精度', () => {
    // 28868646234578944 超出 Number.MAX_SAFE_INTEGER，裸 JSON.parse 会截断
    const body = `{"code":0,"message":"success","data":{"orderId":28868646234578944},"timestamp":1700000000}`;
    const resp = parseApiResponse(body);
    // data.orderId 应作为字符串保留（被 patchLargeIntegers 处理）
    const data = resp.data as { orderId: string };
    expect(data.orderId).toBe('28868646234578944');
  });

  it.each([
    ['9007199254740991', 9007199254740991],
    ['9007199254740992', '9007199254740992'],
    ['9007199254740993', '9007199254740993'],
    ['-9007199254740991', -9007199254740991],
    ['-9007199254740992', '-9007199254740992'],
    ['-9007199254740993', '-9007199254740993'],
    ['9223372036854775807', '9223372036854775807'],
  ] as const)('按安全整数范围保留类型和精度（%s）', (raw, expected) => {
    const response = parseApiResponse(
      '{"code":0,"message":"success","data":{"id":' + raw + '},"timestamp":1700000000}',
    );
    expect((response.data as { id: unknown }).id).toBe(expected);
  });

  it('保留安全的 16 位时间戳与引号内的数字文本', () => {
    const response = parseApiResponse(
      '{"code":0,"message":"success","data":{"time":1700000000000000,' +
      '"note":"9007199254740993"},"timestamp":1700000000}',
    );
    expect(response.data).toEqual({ time: 1700000000000000, note: '9007199254740993' });
  });

  it.each(['9007199254740993.0', '9007199254740993e0', '9007199254740993e-1'])(
    '浮点或指数形式仍按 number 解析（%s）', (raw) => {
      const response = parseApiResponse(
        '{"code":0,"message":"success","data":' + raw + ',"timestamp":1700000000}',
      );
      expect(typeof response.data).toBe('number');
      expect(response.data).toBe(JSON.parse(raw));
    },
  );

  it('正常整数不受影响', () => {
    const body = `{"code":0,"message":"success","data":{"code":200},"timestamp":1700000000}`;
    const resp = parseApiResponse(body);
    const data = resp.data as { code: number };
    expect(data.code).toBe(200);
  });

  it('code != 0 时抛出 TigerError', () => {
    const body = `{"code":1000,"message":"param error","data":null,"timestamp":1700000000}`;
    expect(() => parseApiResponse(body)).toThrow('param error');
  });
});

describe('fix/bug-fixes: unmarshalData 双重编码', () => {
  it('双重编码场景正确解码', () => {
    // 服务端将 data 编码为 JSON 字符串
    const inner = JSON.stringify({ orderId: '123' });
    const data = inner; // typeof data === 'string'
    const result = unmarshalData<{ orderId: string }>(data);
    expect(result?.orderId).toBe('123');
  });

  it('双重编码的 16 位非安全订单 ID 保持字符串精度', () => {
    expect(unmarshalData<{ id: string }>('{"id":9007199254740993}')?.id)
      .toBe('9007199254740993');
  });

  it('null data 返回 undefined', () => {
    expect(unmarshalData(null)).toBeUndefined();
  });
});

describe('conditional order wire fields', () => {
  it('converts nested keys without changing groups, decimals, large IDs or false', () => {
    const request = createApiRequest('place_order', {
      orderType: 'MOO', tradingSessionType: 'RTH', totalQuantityScale: 0,
      triggerCount: 3, outsideRth: false,
      conditions: [
        { id: 1, type: 'PRICE', value: '100.0000', operator: 'GE', conjunction: 'OR',
          contractId: '9223372036854775807', tradingSessionType: 'PRE_RTH_POST' },
        { id: 2, type: 'ASK_PRICE', value: '100.2500', operator: 'LT',
          contractId: '9007199254740993', tradingSessionType: 'OVERNIGHT' },
        { id: 2, type: 'BID_PRICE', value: '99.0000', operator: 'NE', conjunction: 'AND',
          contractId: 42, tradingSessionType: 'HK_AUC_CTS' },
      ],
    });
    expect(JSON.parse(request.bizContent)).toEqual({
      order_type: 'MOO', trading_session_type: 'RTH', total_quantity_scale: 0,
      trigger_count: 3, outside_rth: false,
      conditions: [
        { id: 1, type: 'PRICE', value: '100.0000', operator: 'GE', conjunction: 'OR',
          contract_id: '9223372036854775807', trading_session_type: 'PRE_RTH_POST' },
        { id: 2, type: 'ASK_PRICE', value: '100.2500', operator: 'LT',
          contract_id: '9007199254740993', trading_session_type: 'OVERNIGHT' },
        { id: 2, type: 'BID_PRICE', value: '99.0000', operator: 'NE', conjunction: 'AND',
          contract_id: 42, trading_session_type: 'HK_AUC_CTS' },
      ],
    });
    const conditions = JSON.parse(request.bizContent).conditions;
    expect(Object.keys(conditions[1]).slice(-2)).toEqual(['contract_id', 'trading_session_type']);
  });

  it.each([undefined, null, false, true])('preserves the query filter %s', (isConditionalOrder) => {
    const request = createApiRequest('orders', { account: 'DU123', isConditionalOrder });
    expect(JSON.parse(request.bizContent)).toEqual(isConditionalOrder === undefined
      ? { account: 'DU123' }
      : { account: 'DU123', is_conditional_order: isConditionalOrder });
  });

  it.each([false, true])('keeps HTTP camelCase metadata and int64 IDs (double encoded: %s)', (doubleEncoded) => {
    const detail = '{"conditions":[{"id":1,"value":"100.0000","contractId":9223372036854775807,'
      + '"contractInfo":{"secType":"OPT","symbol":"MSFT","expiry":"20261218","strike":"100.0000",'
      + '"market":"US","right":"CALL","contractMajorDescription":"触发合约","contractExtraDescription":""}}]}';
    const body = doubleEncoded
      ? JSON.stringify({ code: 0, message: 'success', data: detail, timestamp: 1700000000 })
      : '{"code":0,"message":"success","data":' + detail + ',"timestamp":1700000000}';
    const order = unmarshalData<import('../../src').Order>(parseApiResponse(body).data);
    expect(order?.conditions?.[0]).toEqual({
      id: 1, value: '100.0000', contractId: '9223372036854775807',
      contractInfo: { secType: 'OPT', symbol: 'MSFT', expiry: '20261218', strike: '100.0000',
        market: 'US', right: 'CALL', contractMajorDescription: '触发合约', contractExtraDescription: '' },
    });
  });
});

describe('conditional contractId precision before JSON.parse', () => {
  const contractInfo = {
    secType: 'OPT', symbol: 'MSFT', expiry: '20261218', strike: '100.0000',
    market: 'US', right: 'CALL', contractMajorDescription: '触发合约', contractExtraDescription: '',
  };
  const cases = [
    ['9007199254740992', '9007199254740992'],
    ['-9007199254740992', '-9007199254740992'],
    ['9007199254740993', '9007199254740993'],
    ['-9007199254740993', '-9007199254740993'],
    ['9223372036854775807', '9223372036854775807'],
    ['-9223372036854775808', '-9223372036854775808'],
    ['9007199254740991', Number.MAX_SAFE_INTEGER],
    ['-9007199254740991', Number.MIN_SAFE_INTEGER],
  ] as const;

  describe.each(['object', 'array', 'items'] as const)('%s data', (shape) => {
    describe.each([false, true])('double encoded: %s', (doubleEncoded) => {
      it.each(cases)('preserves bare signed integer %s as %s', (literal, expected) => {
        const order = '{"id":123,"symbol":"AAPL","conditions":[{"id":1,"value":"100.0000",'
          + '"contractId":' + literal + ',"contractInfo":' + JSON.stringify(contractInfo) + '},'
          + '{"id":2,"contractId":42},{"id":2,"contractId":"9007199254740993","contractInfo":null}]}';
        const data = shape === 'object' ? order : shape === 'array' ? '[' + order + ']' : '{"items":[' + order + ']}';
        const body = '{"code":0,"message":"success","data":'
          + (doubleEncoded ? JSON.stringify(data) : data) + ',"timestamp":1700000000000000}';
        const response = parseApiResponse(body);
        const result = unmarshalData<import('../../src').Order | import('../../src').Order[]
          | { items: import('../../src').Order[] }>(response.data);
        const detail = Array.isArray(result) ? result[0] : result && 'items' in result ? result.items[0] : result;
        expect(detail?.conditions).toEqual([
          { id: 1, value: '100.0000', contractId: expected, contractInfo },
          { id: 2, contractId: 42 },
          { id: 2, contractId: '9007199254740993', contractInfo: null },
        ]);
        expect(response.timestamp).toBe(1700000000000000);
      });
    });
  });

  it('recognizes escaped property names and keeps whitespace and string contents', () => {
    const data = '{\n "cond\\u0069tions" : [\n {"contract\\u0049d" : 9007199254740993,'
      + '"value":"100.0000","contractInfo":{"symbol":"quoted \\"symbol\\""}},'
      + '{"contractId": null}, {"contractId":"9223372036854775807"} ] }';
    const result = unmarshalData<import('../../src').Order>(data);
    expect(result?.conditions).toEqual([
      { contractId: '9007199254740993', value: '100.0000', contractInfo: { symbol: 'quoted "symbol"' } },
      { contractId: null }, { contractId: '9223372036854775807' },
    ]);
  });

  it.each(['9007199254740993.0', '9007199254740993e0'])('keeps non-integer literal %s on the original path', (literal) => {
    const data = '{"conditions":[{"contractId":' + literal + '}]}';
    const result = unmarshalData<import('../../src').Order>(data);
    expect(result?.conditions?.[0].contractId).toBe(Number(literal));
  });

  it('keeps invalid JSON and double-encoded non-JSON error behavior', () => {
    expect(() => parseApiResponse('{"code":0,"data":{"conditions":[{"contractId":9007199254740993}]}')).toThrow();
    expect(unmarshalData('not JSON')).toBe('not JSON');
  });
});
