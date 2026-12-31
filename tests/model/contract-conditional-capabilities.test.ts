import { describe, expect, it, vi } from 'vitest';
import type { HttpClient } from '../../src/client/http-client';
import type { Contract } from '../../src/model/contract';
import { TradeClient } from '../../src/trade/trade-client';

function clientWithData(data: unknown): TradeClient {
  const http = { executeRequest: vi.fn().mockResolvedValue({ data }) };
  return new TradeClient(http as unknown as HttpClient, 'test-account');
}

describe('Contract conditional-order response fields', () => {
  it('preserves three fields through single, legacy and batch query parsing', async () => {
    const contract: Contract = {
      contractId: 2030, symbol: 'AAPL', secType: 'STK',
      conditionalOrderSupported: true,
      availableConditionalOrderTypes: ['LMT', 'MKT'],
    };
    for (const data of [contract, JSON.stringify(contract)]) {
      const actual = await clientWithData(data).getContractV3({ symbol: 'AAPL', secType: 'STK' });
      expect(actual?.contractId).toBe(2030);
      expect(actual?.conditionalOrderSupported).toBe(true);
      expect(actual?.availableConditionalOrderTypes).toEqual(['LMT', 'MKT']);
    }
    for (const data of [[contract], { items: [contract] }, JSON.stringify({ items: [contract] })]) {
      const legacy = await clientWithData(data).getContract('AAPL', 'STK');
      const batch = await clientWithData(data).getContracts(['AAPL'], 'STK');
      expect(legacy[0]).toEqual(contract);
      expect(batch[0]).toEqual(contract);
    }
  });

  it('preserves false and an explicitly empty array', async () => {
    const actual = await clientWithData({
      contractId: 2030, symbol: 'AAPL', secType: 'STK',
      conditionalOrderSupported: false, availableConditionalOrderTypes: [],
    }).getContractV3({ symbol: 'AAPL', secType: 'STK' });
    expect(actual?.conditionalOrderSupported).toBe(false);
    expect(actual?.availableConditionalOrderTypes).toEqual([]);
  });

  it('keeps missing fields undefined and explicit null fields null', async () => {
    const base: Contract = { contractId: 2030, symbol: 'AAPL', secType: 'STK' };
    const missing = await clientWithData(base).getContractV3({ symbol: 'AAPL', secType: 'STK' });
    expect(missing?.conditionalOrderSupported).toBeUndefined();
    expect(missing?.availableConditionalOrderTypes).toBeUndefined();
    const explicitNull = await clientWithData({
      ...base, conditionalOrderSupported: null, availableConditionalOrderTypes: null,
    }).getContractV3({ symbol: 'AAPL', secType: 'STK' });
    expect(explicitNull?.conditionalOrderSupported).toBeNull();
    expect(explicitNull?.availableConditionalOrderTypes).toBeNull();
  });

  it('does not restrict upstream order types to a local enum', async () => {
    const actual = await clientWithData({
      contractId: 2030, symbol: 'AAPL', secType: 'STK',
      conditionalOrderSupported: true,
      availableConditionalOrderTypes: ['FUTURE_ORDER_TYPE'],
    }).getContractV3({ symbol: 'AAPL', secType: 'STK' });
    expect(actual?.availableConditionalOrderTypes).toEqual(['FUTURE_ORDER_TYPE']);
  });
});
