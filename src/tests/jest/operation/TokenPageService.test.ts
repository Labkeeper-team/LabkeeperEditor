import { RequestResult } from '../../../model/rpi';
import { Events } from '../../../model/service/ObserverService.ts';
import { mockContext } from '../common.ts';

/** GH-331: по окну оплаты видно, где человек остановился */

const PRICE_ID = '5f0c1c2e-1b7a-4c1e-9d1a-0c2b3d4e5f60';

const setup = () => {
    const ctx = mockContext();
    const onEvent = jest.spyOn(ctx.observerService, 'onEvent');
    const events = (name: string) =>
        onEvent.mock.calls
            .filter(([event]) => event === name)
            .map(([, properties]) => properties);
    return { ...ctx, events };
};

const answer = (
    code: number,
    body: unknown = {},
    extra: Partial<RequestResult> = {}
) => ({
    code,
    body,
    isOk: code >= 200 && code < 300,
    isUnauth: code === 401,
    isForbidden: false,
    ...extra,
});

test('закрытое окно оплаты называет отмеченные галочки', () => {
    const { tokenPageService, events } = setup();

    tokenPageService.onPurchaseModalClosed(PRICE_ID, [
        'offer',
        'privacy_policy',
    ]);

    expect(events(Events.EVENT_PAYMENT_MODAL_CLOSED)).toEqual([
        expect.objectContaining({
            token_price_id: PRICE_ID,
            checked: 'offer,privacy_policy',
            checked_count: 2,
        }),
    ]);
});

test('окно, закрытое без галочек, это тоже событие', () => {
    const { tokenPageService, events } = setup();

    tokenPageService.onPurchaseModalClosed(PRICE_ID, []);

    expect(events(Events.EVENT_PAYMENT_MODAL_CLOSED)).toEqual([
        expect.objectContaining({ checked: '', checked_count: 0 }),
    ]);
});

test('«Оплатить» пишется до ответа сервера, удачная покупка ошибкой не считается', async () => {
    const { tokenPageService, rpi, events } = setup();
    rpi.createBillingPurchaseRequest = jest
        .fn()
        .mockResolvedValue(answer(200, { token: 'widget' }));

    await tokenPageService.onBillingPurchaseCreate(PRICE_ID);

    expect(events(Events.EVENT_PAYMENT_PAY_CLICKED)).toEqual([
        expect.objectContaining({ token_price_id: PRICE_ID }),
    ]);
    expect(events(Events.EVENT_PAYMENT_STARTED)).toHaveLength(1);
    expect(events(Events.EVENT_PAYMENT_PURCHASE_FAILED)).toEqual([]);
});

test('покупка, которую сервер не создал, пишется с кодом ответа', async () => {
    const { tokenPageService, rpi, repository, events } = setup();
    rpi.createBillingPurchaseRequest = jest.fn().mockResolvedValue(answer(500));

    await tokenPageService.onBillingPurchaseCreate(PRICE_ID);

    expect(events(Events.EVENT_PAYMENT_PURCHASE_FAILED)).toEqual([
        expect.objectContaining({ token_price_id: PRICE_ID, http_code: 500 }),
    ]);
    expect(repository.billingViewModelRepository.purchaseRequestState()).toBe(
        'error'
    );
});

test('обрыв связи при создании покупки так и пишется', async () => {
    const { tokenPageService, rpi, events } = setup();
    rpi.createBillingPurchaseRequest = jest
        .fn()
        .mockResolvedValue(answer(0, undefined, { isNetworkError: true }));

    await tokenPageService.onBillingPurchaseCreate(PRICE_ID);

    const [failed] = events(Events.EVENT_PAYMENT_PURCHASE_FAILED);
    expect(failed).toMatchObject({ network_error: true });
    expect(failed).not.toHaveProperty('http_code');
});

test('покупка без токена виджета тоже ошибка создания', async () => {
    const { tokenPageService, rpi, events } = setup();
    rpi.createBillingPurchaseRequest = jest
        .fn()
        .mockResolvedValue(answer(200, { yookassa: {} }));

    await tokenPageService.onBillingPurchaseCreate(PRICE_ID);

    expect(events(Events.EVENT_PAYMENT_PURCHASE_FAILED)).toEqual([
        expect.objectContaining({
            http_code: 200,
            reason: 'missing_widget_token',
        }),
    ]);
});
