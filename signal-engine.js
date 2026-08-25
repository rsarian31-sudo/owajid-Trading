/* =========================================================
   OWAJID TRADING
   SIGNAL ENGINE
   Free Client-Side SMC / Price Action Engine
   ========================================================= */

(function () {

    "use strict";

    /* =====================================================
       GLOBAL CONFIG
    ===================================================== */

    const ENGINE_VERSION = "1.0.0";

    const DEFAULT_SYMBOL = "BINANCE:BTCUSDT";
    const DEFAULT_INTERVAL = "15m";

    const BINANCE_API =
        "https://api.binance.com/api/v3/klines";

    const MAX_CANDLES = 300;

    const RR_RATIO = 3;

    const MIN_SIGNAL_SCORE = 6;

    let state = {

        symbol: DEFAULT_SYMBOL,

        interval: DEFAULT_INTERVAL,

        candles: [],

        analysis: null,

        lastClosedCandleTime: 0,

        running: false,

        timer: null

    };


    /* =====================================================
       TIMEFRAME MAP
    ===================================================== */

    const TIMEFRAMES = {

        "1m":  "1m",
        "3m":  "3m",
        "5m":  "5m",
        "15m": "15m",
        "30m": "30m",
        "1h":  "1h",
        "2h":  "2h",
        "4h":  "4h",
        "6h":  "6h",
        "12h": "12h",
        "1d":  "1d",
        "3d":  "3d",
        "1w":  "1w"

    };


    /* =====================================================
       UTILITIES
    ===================================================== */

    function safeNumber(value, fallback = 0) {

        const number = Number(value);

        return Number.isFinite(number)
            ? number
            : fallback;

    }


    function clamp(value, min, max) {

        return Math.max(
            min,
            Math.min(max, value)
        );

    }


    function roundPrice(value) {

        if (!Number.isFinite(value)) {
            return "--";
        }

        if (value >= 1000) {
            return value.toFixed(2);
        }

        if (value >= 100) {
            return value.toFixed(3);
        }

        if (value >= 1) {
            return value.toFixed(4);
        }

        return value.toFixed(6);

    }


    function getDisplaySymbol(symbol) {

        if (!symbol) {
            return "--";
        }

        return symbol
            .split(":")
            .pop()
            .replace("/", "")
            .toUpperCase();

    }


    function normalizeInterval(interval) {

        if (!interval) {
            return DEFAULT_INTERVAL;
        }

        const value =
            String(interval)
                .toLowerCase()
                .trim();

        return TIMEFRAMES[value]
            ? value
            : DEFAULT_INTERVAL;

    }


    function normalizeBinanceSymbol(symbol) {

        if (!symbol) {
            return null;
        }

        let value =
            String(symbol)
                .trim()
                .toUpperCase();

        if (value.includes(":")) {

            value =
                value.split(":").pop();

        }

        value =
            value
                .replace("/", "")
                .replace("-", "")
                .replace("_", "");

        /*
         Only Binance-style crypto symbols
         are accepted here.
        */

        const valid =
            /^[A-Z0-9]{5,20}$/.test(value);

        return valid
            ? value
            : null;

    }


    /* =====================================================
       FETCH BINANCE CANDLES
    ===================================================== */

    async function fetchBinanceCandles(
        symbol,
        interval,
        limit = MAX_CANDLES
    ) {

        const cleanSymbol =
            normalizeBinanceSymbol(symbol);

        if (!cleanSymbol) {

            throw new Error(
                "Unsupported Binance symbol."
            );

        }

        const cleanInterval =
            normalizeInterval(interval);

        const url =
            BINANCE_API +
            "?symbol=" +
            encodeURIComponent(cleanSymbol) +
            "&interval=" +
            encodeURIComponent(cleanInterval) +
            "&limit=" +
            limit;

        const response =
            await fetch(url, {
                method: "GET",
                cache: "no-store"
            });

        if (!response.ok) {

            throw new Error(
                "Market data request failed: " +
                response.status
            );

        }

        const data =
            await response.json();

        if (!Array.isArray(data)) {

            throw new Error(
                "Invalid market data."
            );

        }

        return data.map(function (candle) {

            return {

                time:
                    safeNumber(candle[0]),

                open:
                    safeNumber(candle[1]),

                high:
                    safeNumber(candle[2]),

                low:
                    safeNumber(candle[3]),

                close:
                    safeNumber(candle[4]),

                volume:
                    safeNumber(candle[5]),

                closeTime:
                    safeNumber(candle[6])

            };

        });

    }


    /* =====================================================
       BASIC PRICE FUNCTIONS
    ===================================================== */

    function highest(candles) {

        if (!candles.length) {
            return 0;
        }

        return Math.max.apply(
            null,
            candles.map(
                c => c.high
            )
        );

    }


    function lowest(candles) {

        if (!candles.length) {
            return 0;
        }

        return Math.min.apply(
            null,
            candles.map(
                c => c.low
            )
        );

    }


    function average(values) {

        if (!values.length) {
            return 0;
        }

        return values.reduce(
            (sum, value) =>
                sum + value,
            0
        ) / values.length;

    }


    function trueRange(current, previous) {

        if (!previous) {

            return (
                current.high -
                current.low
            );

        }

        return Math.max(

            current.high -
            current.low,

            Math.abs(
                current.high -
                previous.close
            ),

            Math.abs(
                current.low -
                previous.close
            )

        );

    }


    function calculateATR(
        candles,
        period = 14
    ) {

        if (
            candles.length <
            period + 1
        ) {

            return 0;

        }

        const ranges = [];

        for (
            let i = 1;
            i < candles.length;
            i++
        ) {

            ranges.push(
                trueRange(
                    candles[i],
                    candles[i - 1]
                )
            );

        }

        const recent =
            ranges.slice(-period);

        return average(recent);

    }


    /* =====================================================
       EMA
    ===================================================== */

    function calculateEMA(
        candles,
        period
    ) {

        if (
            candles.length <
            period
        ) {

            return 0;

        }

        const closes =
            candles.map(
                c => c.close
            );

        let ema =
            average(
                closes.slice(
                    0,
                    period
                )
            );

        const multiplier =
            2 / (period + 1);

        for (
            let i = period;
            i < closes.length;
            i++
        ) {

            ema =
                (
                    closes[i] -
                    ema
                ) *
                multiplier +
                ema;

        }

        return ema;

    }


    /* =====================================================
       RSI
    ===================================================== */

    function calculateRSI(
        candles,
        period = 14
    ) {

        if (
            candles.length <
            period + 1
        ) {

            return 50;

        }

        let gains = 0;
        let losses = 0;

        for (
            let i = 1;
            i <= period;
            i++
        ) {

            const difference =
                candles[i].close -
                candles[i - 1].close;

            if (difference >= 0) {

                gains += difference;

            } else {

                losses +=
                    Math.abs(
                        difference
                    );

            }

        }

        let averageGain =
            gains / period;

        let averageLoss =
            losses / period;

        for (
            let i = period + 1;
            i < candles.length;
            i++
        ) {

            const difference =
                candles[i].close -
                candles[i - 1].close;

            const gain =
                difference > 0
                    ? difference
                    : 0;

            const loss =
                difference < 0
                    ? Math.abs(difference)
                    : 0;

            averageGain =
                (
                    averageGain *
                    (period - 1) +
                    gain
                ) / period;

            averageLoss =
                (
                    averageLoss *
                    (period - 1) +
                    loss
                ) / period;

        }

        if (averageLoss === 0) {
            return 100;
        }

        const rs =
            averageGain /
            averageLoss;

        return 100 -
            (
                100 /
                (1 + rs)
            );

    }


    /* =====================================================
       SWING DETECTION
    ===================================================== */

    function findSwingHighs(
        candles,
        strength = 2
    ) {

        const swings = [];

        for (
            let i = strength;
            i < candles.length - strength;
            i++
        ) {

            let isHigh = true;

            for (
                let j = 1;
                j <= strength;
                j++
            ) {

                if (
                    candles[i].high <=
                    candles[i - j].high ||
                    candles[i].high <=
                    candles[i + j].high
                ) {

                    isHigh = false;
                    break;

                }

            }

            if (isHigh) {

                swings.push({

                    index: i,

                    price:
                        candles[i].high,

                    time:
                        candles[i].time

                });

            }

        }

        return swings;

    }


    function findSwingLows(
        candles,
        strength = 2
    ) {

        const swings = [];

        for (
            let i = strength;
            i < candles.length - strength;
            i++
        ) {

            let isLow = true;

            for (
                let j = 1;
                j <= strength;
                j++
            ) {

                if (
                    candles[i].low >=
                    candles[i - j].low ||
                    candles[i].low >=
                    candles[i + j].low
                ) {

                    isLow = false;
                    break;

                }

            }

            if (isLow) {

                swings.push({

                    index: i,

                    price:
                        candles[i].low,

                    time:
                        candles[i].time

                });

            }

        }

        return swings;

    }


    /* =====================================================
       MARKET STRUCTURE
    ===================================================== */

    function detectMarketStructure(
        candles
    ) {

        const highs =
            findSwingHighs(
                candles,
                2
            );

        const lows =
            findSwingLows(
                candles,
                2
            );

        if (
            highs.length < 2 ||
            lows.length < 2
        ) {

            return {

                trend: "NEUTRAL",

                hh: false,

                hl: false,

                lh: false,

                ll: false

            };

        }

        const h1 =
            highs[highs.length - 2];

        const h2 =
            highs[highs.length - 1];

        const l1 =
            lows[lows.length - 2];

        const l2 =
            lows[lows.length - 1];

        const hh =
            h2.price > h1.price;

        const hl =
            l2.price > l1.price;

        const lh =
            h2.price < h1.price;

        const ll =
            l2.price < l1.price;

        let trend =
            "NEUTRAL";

        if (hh && hl) {

            trend = "BULLISH";

        } else if (lh && ll) {

            trend = "BEARISH";

        }

        return {

            trend,

            hh,

            hl,

            lh,

            ll,

            highs,

            lows

        };

    }


    /* =====================================================
       LIQUIDITY SWEEP
    ===================================================== */

    function detectLiquiditySweep(
        candles
    ) {

        if (
            candles.length < 10
        ) {

            return {

                bullish: false,

                bearish: false,

                price: 0

            };

        }

        const current =
            candles[candles.length - 1];

        const previous =
            candles.slice(
                -8,
                -1
            );

        const previousHigh =
            highest(previous);

        const previousLow =
            lowest(previous);

        const bullishSweep =
            current.low <
                previousLow &&
            current.close >
                previousLow;

        const bearishSweep =
            current.high >
                previousHigh &&
            current.close <
                previousHigh;

        return {

            bullish:
                bullishSweep,

            bearish:
                bearishSweep,

            price:
                current.close,

            sweptHigh:
                previousHigh,

            sweptLow:
                previousLow

        };

    }


    /* =====================================================
       BOS
    ===================================================== */

    function detectBOS(
        candles,
        structure
    ) {

        if (
            candles.length < 5 ||
            !structure.highs ||
            !structure.lows
        ) {

            return {

                bullish: false,

                bearish: false

            };

        }

        const current =
            candles[candles.length - 1];

        const lastHigh =
            structure.highs[
                structure.highs.length - 1
            ];

        const lastLow =
            structure.lows[
                structure.lows.length - 1
            ];

        return {

            bullish:
                current.close >
                lastHigh.price,

            bearish:
                current.close <
                lastLow.price

        };

    }


    /* =====================================================
       MSS / CHOCH
    ===================================================== */

    function detectMSS(
        candles,
        structure
    ) {

        const sweep =
            detectLiquiditySweep(
                candles
            );

        const bos =
            detectBOS(
                candles,
                structure
            );

        const bullish =
            sweep.bullish &&
            bos.bullish;

        const bearish =
            sweep.bearish &&
            bos.bearish;

        return {

            bullish,

            bearish

        };

    }


    /* =====================================================
       FAIR VALUE GAP
    ===================================================== */

    function detectFVG(
        candles
    ) {

        if (
            candles.length < 5
        ) {

            return {

                bullish: false,

                bearish: false,

                zone: null

            };

        }

        const a =
            candles[
                candles.length - 3
            ];

        const b =
            candles[
                candles.length - 2
            ];

        const c =
            candles[
                candles.length - 1
            ];

        /*
          Bullish FVG:
          candle A high < candle C low

          Bearish FVG:
          candle A low > candle C high
        */

        const bullish =
            a.high < c.low;

        const bearish =
            a.low > c.high;

        let zone = null;

        if (bullish) {

            zone = {

                type: "BULLISH",

                low: a.high,

                high: c.low

            };

        }

        if (bearish) {

            zone = {

                type: "BEARISH",

                low: c.high,

                high: a.low

            };

        }

        return {

            bullish,

            bearish,

            zone

        };

    }


    /* =====================================================
       DISPLACEMENT
    ===================================================== */

    function detectDisplacement(
        candles
    ) {

        if (
            candles.length < 20
        ) {

            return {

                bullish: false,

                bearish: false,

                strength: 0

            };

        }

        const current =
            candles[
                candles.length - 1
            ];

        const body =
            Math.abs(
                current.close -
                current.open
            );

        const range =
            current.high -
            current.low;

        if (range <= 0) {

            return {

                bullish: false,

                bearish: false,

                strength: 0

            };

        }

        const bodyRatio =
            body / range;

        const previousRanges =
            candles
                .slice(-20, -1)
                .map(
                    c =>
                        c.high -
                        c.low
                );

        const averageRange =
            average(
                previousRanges
            );

        const largeCandle =
            range >
            averageRange * 1.4;

        const strongBody =
            bodyRatio >= 0.65;

        const bullish =
            current.close >
                current.open &&
            largeCandle &&
            strongBody;

        const bearish =
            current.close <
                current.open &&
            largeCandle &&
            strongBody;

        const strength =
            clamp(
                (
                    range /
                    Math.max(
                        averageRange,
                        0.00000001
                    )
                ) * 50 +
                bodyRatio * 50,
                0,
                100
            );

        return {

            bullish,

            bearish,

            strength

        };

    }


    /* =====================================================
       ORDER BLOCK
    ===================================================== */

    function detectOrderBlock(
        candles
    ) {

        if (
            candles.length < 10
        ) {

            return null;

        }

        const displacement =
            detectDisplacement(
                candles
            );

        const index =
            candles.length - 2;

        const candle =
            candles[index];

        const next =
            candles[index + 1];

        if (
            displacement.bullish &&
            candle.close <
            candle.open &&
            next.close >
            candle.high
        ) {

            return {

                type: "BULLISH",

                high:
                    candle.high,

                low:
                    candle.low

            };

        }

        if (
            displacement.bearish &&
            candle.close >
            candle.open &&
            next.close <
            candle.low
        ) {

            return {

                type: "BEARISH",

                high:
                    candle.high,

                low:
                    candle.low

            };

        }

        return null;

    }


    /* =====================================================
       SUPPLY / DEMAND ZONES
    ===================================================== */

    function buildZones(
        candles
    ) {

        const highs =
            findSwingHighs(
                candles,
                3
            );

        const lows =
            findSwingLows(
                candles,
                3
            );

        const demand =
            lows
                .slice(-3)
                .reverse()
                .map(
                    (item, index) => {

                        const candle =
                            candles[
                                item.index
                            ];

                        return {

                            name:
                                "D" +
                                (index + 1),

                            low:
                                candle.low,

                            high:
                                candle.high,

                            score: 0,

                            status:
                                "WAITING"

                        };

                    }
                );

        const supply =
            highs
                .slice(-3)
                .reverse()
                .map(
                    (item, index) => {

                        const candle =
                            candles[
                                item.index
                            ];

                        return {

                            name:
                                "S" +
                                (index + 1),

                            low:
                                candle.low,

                            high:
                                candle.high,

                            score: 0,

                            status:
                                "WAITING"

                        };

                    }
                );

        return {

            demand,

            supply

        };

    }


    /* =====================================================
       ZONE PROXIMITY
    ===================================================== */

    function findNearestZone(
        price,
        zones
    ) {

        const allZones = [

            ...(zones.demand || []),

            ...(zones.supply || [])

        ];

        if (!allZones.length) {

            return null;

        }

        let nearest = null;

        let distance =
            Infinity;

        allZones.forEach(
            zone => {

                const zoneCenter =
                    (
                        zone.low +
                        zone.high
                    ) / 2;

                const d =
                    Math.abs(
                        price -
                        zoneCenter
                    );

                if (d < distance) {

                    distance = d;

                    nearest = zone;

                }

            }
        );

        return nearest;

    }


    /* =====================================================
       HTF TREND
    ===================================================== */

    function detectHTFTrend(
        candles
    ) {

        const ema20 =
            calculateEMA(
                candles,
                20
            );

        const ema50 =
            calculateEMA(
                candles,
                50
            );

        const ema200 =
            calculateEMA(
                candles,
                200
            );

        if (
            !ema20 ||
            !ema50
        ) {

            return "NEUTRAL";

        }

        if (
            ema20 > ema50 &&
            (
                !ema200 ||
                ema50 > ema200
            )
        ) {

            return "BULLISH";

        }

        if (
            ema20 < ema50 &&
            (
                !ema200 ||
                ema50 < ema200
            )
        ) {

            return "BEARISH";

        }

        return "NEUTRAL";

    }


    /* =====================================================
       CONFIRMATION
    ===================================================== */

    function detectConfirmation(
        candles
    ) {

        if (
            candles.length < 5
        ) {

            return {

                bullish: false,

                bearish: false

            };

        }

        const current =
            candles[
                candles.length - 1
            ];

        const previous =
            candles[
                candles.length - 2
            ];

        const bullishEngulfing =
            current.close >
                current.open &&
            previous.close <
                previous.open &&
            current.close >
                previous.open &&
            current.open <
                previous.close;

        const bearishEngulfing =
            current.close <
                current.open &&
            previous.close >
                previous.open &&
            current.close <
                previous.open &&
            current.open >
                previous.close;

        const currentRange =
            current.high -
            current.low;

        const lowerWick =
            Math.min(
                current.open,
                current.close
            ) -
            current.low;

        const upperWick =
            current.high -
            Math.max(
                current.open,
                current.close
            );

        const bullishRejection =
            currentRange > 0 &&
            lowerWick /
            currentRange >
            0.45 &&
            current.close >
            current.open;

        const bearishRejection =
            currentRange > 0 &&
            upperWick /
            currentRange >
            0.45 &&
            current.close <
            current.open;

        return {

            bullish:
                bullishEngulfing ||
                bullishRejection,

            bearish:
                bearishEngulfing ||
                bearishRejection

        };

    }


    /* =====================================================
       SIGNAL SCORING
    ===================================================== */

    function scoreSignal(
        context
    ) {

        let buy = 0;

        let sell = 0;

        const reasonsBuy = [];

        const reasonsSell = [];


        if (
            context.liquidity.bullish
        ) {

            buy++;

            reasonsBuy.push(
                "Liquidity Sweep"
            );

        }

        if (
            context.liquidity.bearish
        ) {

            sell++;

            reasonsSell.push(
                "Liquidity Sweep"
            );

        }


        if (
            context.mss.bullish
        ) {

            buy++;

            reasonsBuy.push(
                "MSS / CHOCH"
            );

        }

        if (
            context.mss.bearish
        ) {

            sell++;

            reasonsSell.push(
                "MSS / CHOCH"
            );

        }


        if (
            context.bos.bullish
        ) {

            buy++;

            reasonsBuy.push(
                "BOS"
            );

        }

        if (
            context.bos.bearish
        ) {

            sell++;

            reasonsSell.push(
                "BOS"
            );

        }


        if (
            context.orderBlock &&
            context.orderBlock.type ===
                "BULLISH"
        ) {

            buy++;

            reasonsBuy.push(
                "Order Block"
            );

        }

        if (
            context.orderBlock &&
            context.orderBlock.type ===
                "BEARISH"
        ) {

            sell++;

            reasonsSell.push(
                "Order Block"
            );

        }


        if (
            context.fvg.bullish
        ) {

            buy++;

            reasonsBuy.push(
                "FVG"
            );

        }

        if (
            context.fvg.bearish
        ) {

            sell++;

            reasonsSell.push(
                "FVG"
            );

        }


        if (
            context.displacement.bullish
        ) {

            buy++;

            reasonsBuy.push(
                "Displacement"
            );

        }

        if (
            context.displacement.bearish
        ) {

            sell++;

            reasonsSell.push(
                "Displacement"
            );

        }


        if (
            context.htfTrend ===
            "BULLISH"
        ) {

            buy++;

            reasonsBuy.push(
                "HTF Trend"
            );

        }

        if (
            context.htfTrend ===
            "BEARISH"
        ) {

            sell++;

            reasonsSell.push(
                "HTF Trend"
            );

        }


        if (
            context.confirmation.bullish
        ) {

            buy++;

            reasonsBuy.push(
                "Confirmation"
            );

        }

        if (
            context.confirmation.bearish
        ) {

            sell++;

            reasonsSell.push(
                "Confirmation"
            );

        }


        let direction =
            "WAITING";

        let score = 0;

        let reasons = [];


        if (
            buy >= MIN_SIGNAL_SCORE &&
            buy > sell
        ) {

            direction = "BUY";

            score = buy;

            reasons = reasonsBuy;

        } else if (
            sell >= MIN_SIGNAL_SCORE &&
            sell > buy
        ) {

            direction = "SELL";

            score = sell;

            reasons = reasonsSell;

        } else {

            score =
                Math.max(
                    buy,
                    sell
                );

        }


        return {

            direction,

            score,

            buyScore: buy,

            sellScore: sell,

            reasons

        };

    }


    /* =====================================================
       ENTRY / SL / TP
    ===================================================== */

    function calculateTradeLevels(
        candles,
        direction,
        atr,
        zones
    ) {

        if (
            !candles.length ||
            direction === "WAITING"
        ) {

            return {

                entry: 0,

                stopLoss: 0,

                takeProfit: 0

            };

        }

        const current =
            candles[
                candles.length - 1
            ];

        const entry =
            current.close;

        const safeATR =
            atr ||
            (
                current.high -
                current.low
            );

        let stopLoss;

        let takeProfit;


        if (
            direction === "BUY"
        ) {

            const nearestDemand =
                zones.demand.length
                    ? zones.demand[
                        zones.demand.length - 1
                    ]
                    : null;

            stopLoss =
                nearestDemand
                    ? nearestDemand.low -
                      safeATR * 0.15
                    : entry -
                      safeATR * 1.5;

            const risk =
                entry -
                stopLoss;

            takeProfit =
                entry +
                risk * RR_RATIO;

        } else {

            const nearestSupply =
                zones.supply.length
                    ? zones.supply[
                        zones.supply.length - 1
                    ]
                    : null;

            stopLoss =
                nearestSupply
                    ? nearestSupply.high +
                      safeATR * 0.15
                    : entry +
                      safeATR * 1.5;

            const risk =
                stopLoss -
                entry;

            takeProfit =
                entry -
                risk * RR_RATIO;

        }


        return {

            entry,

            stopLoss,

            takeProfit,

            risk:
                Math.abs(
                    entry -
                    stopLoss
                ),

            rr:
                RR_RATIO

        };

    }


    /* =====================================================
       FULL MARKET ANALYSIS
    ===================================================== */

    function analyzeMarket(
        candles
    ) {

        if (
            !Array.isArray(candles) ||
            candles.length < 60
        ) {

            return {

                signal: "WAITING",

                score: 0,

                message:
                    "Not enough candle data.",

                strategy: {},

                zones: {

                    demand: [],

                    supply: []

                }

            };

        }


        /*
          Ignore the currently forming candle.

          This is important because the user
          wants candle-close confirmation.
        */

        const closedCandles =
            candles.slice(
                0,
                -1
            );


        const structure =
            detectMarketStructure(
                closedCandles
            );

        const liquidity =
            detectLiquiditySweep(
                closedCandles
            );

        const bos =
            detectBOS(
                closedCandles,
                structure
            );

        const mss =
            detectMSS(
                closedCandles,
                structure
            );

        const fvg =
            detectFVG(
                closedCandles
            );

        const displacement =
            detectDisplacement(
                closedCandles
            );

        const orderBlock =
            detectOrderBlock(
                closedCandles
            );

        const htfTrend =
            detectHTFTrend(
                closedCandles
            );

        const confirmation =
            detectConfirmation(
                closedCandles
            );

        const atr =
            calculateATR(
                closedCandles,
                14
            );

        const rsi =
            calculateRSI(
                closedCandles,
                14
            );

        const ema20 =
            calculateEMA(
                closedCandles,
                20
            );

        const ema50 =
            calculateEMA(
                closedCandles,
                50
            );

        const zones =
            buildZones(
                closedCandles
            );


        const context = {

            structure,

            liquidity,

            bos,

            mss,

            fvg,

            displacement,

            orderBlock,

            htfTrend,

            confirmation,

            atr,

            rsi,

            ema20,

            ema50

        };


        const score =
            scoreSignal(
                context
            );


        const trade =
            calculateTradeLevels(
                closedCandles,

                score.direction,

                atr,

                zones
            );


        const currentPrice =
            closedCandles[
                closedCandles.length - 1
            ].close;


        const nearestZone =
            findNearestZone(
                currentPrice,
                zones
            );


        let zoneStatus =
            "WAITING";


        if (nearestZone) {

            const inside =
                currentPrice >=
                    nearestZone.low &&
                currentPrice <=
                    nearestZone.high;

            if (inside) {

                zoneStatus =
                    nearestZone.name +
                    " ACTIVE";

            } else {

                zoneStatus =
                    "NEAR " +
                    nearestZone.name;

            }

        }


        return {

            signal:
                score.direction,

            score:
                score.score,

            buyScore:
                score.buyScore,

            sellScore:
                score.sellScore,

            reasons:
                score.reasons,

            currentPrice,

            entry:
                trade.entry,

            stopLoss:
                trade.stopLoss,

            takeProfit:
                trade.takeProfit,

            rr:
                trade.rr || RR_RATIO,

            atr,

            rsi,

            ema20,

            ema50,

            trend:
                structure.trend,

            htfTrend,

            zones,

            nearestZone,

            zoneStatus,

            magnet:
                nearestZone
                    ? nearestZone.name
                    : "--",

            strategy: {

                liquiditySweep:
                    liquidity.bullish ||
                    liquidity.bearish,

                mss:
                    mss.bullish ||
                    mss.bearish,

                bos:
                    bos.bullish ||
                    bos.bearish,

                orderBlock:
                    Boolean(
                        orderBlock
                    ),

                fvg:
                    fvg.bullish ||
                    fvg.bearish,

                displacement:
                    displacement.bullish ||
                    displacement.bearish,

                htfTrend:
                    htfTrend !==
                    "NEUTRAL",

                confirmation:
                    confirmation.bullish ||
                    confirmation.bearish

            },

            timestamp:
                Date.now()

        };

    }


    /* =====================================================
       DOM HELPERS
    ===================================================== */

    function getElement(id) {

        return document.getElementById(id);

    }


    function setText(
        id,
        value
    ) {

        const element =
            getElement(id);

        if (element) {

            element.textContent =
                value;

        }

    }


    /* =====================================================
       UPDATE SIGNAL UI
    ===================================================== */

    function updateSignalUI(
        analysis
    ) {

        if (!analysis) {
            return;
        }


        /* Signal */

        const signalElement =
            getElement(
                "signalValue"
            );


        if (signalElement) {

            signalElement.textContent =
                analysis.signal;

            signalElement.classList.remove(
                "waiting"
            );

            signalElement.classList.remove(
                "buy"
            );

            signalElement.classList.remove(
                "sell"
            );

            if (
                analysis.signal ===
                "BUY"
            ) {

                signalElement.classList.add(
                    "buy"
                );

            } else if (
                analysis.signal ===
                "SELL"
            ) {

                signalElement.classList.add(
                    "sell"
                );

            } else {

                signalElement.classList.add(
                    "waiting"
                );

            }

        }


        /* Score */

        setText(
            "scoreValue",

            analysis.score +
            "/10"
        );


        /* Price */

        setText(
            "currentPrice",

            roundPrice(
                analysis.currentPrice
            )
        );


        /* Zone */

        setText(
            "nearestZone",

            analysis.nearestZone
                ? analysis.nearestZone.name
                : "--"
        );


        setText(
            "zoneStatus",

            analysis.zoneStatus ||
            "WAITING"
        );


        /* Magnet */

        setText(
            "magnetStatus",

            analysis.magnet ||
            "--"
        );


        /* Entry */

        setText(
            "entryPrice",

            roundPrice(
                analysis.entry
            )
        );


        /* SL */

        setText(
            "stopLoss",

            roundPrice(
                analysis.stopLoss
            )
        );


        /* TP */

        setText(
            "takeProfit",

            roundPrice(
                analysis.takeProfit
            )
        );


        /* Trend */

        setText(
            "marketTrend",

            analysis.trend ||
            "NEUTRAL"
        );


        setText(
            "htfTrend",

            analysis.htfTrend ||
            "NEUTRAL"
        );


        /* Update strategy */

        updateStrategyUI(
            analysis.strategy
        );


        /* Update zones */

        updateZonesUI(
            analysis.zones
        );

    }


    /* =====================================================
       STRATEGY UI
    ===================================================== */

    function updateStrategyUI(
        strategy
    ) {

        if (!strategy) {
            return;
        }


        const mapping = {

            liquiditySweep:
                "Liquidity Sweep",

            mss:
                "MSS / CHOCH",

            bos:
                "BOS",

            orderBlock:
                "Order Block",

            fvg:
                "FVG",

            displacement:
                "Displacement",

            htfTrend:
                "HTF Trend",

            confirmation:
                "Confirmation"

        };


        Object.keys(mapping)
            .forEach(
                key => {

                    const boxes =
                        Array.from(
                            document.querySelectorAll(
                                ".strategy-box"
                            )
                        );

                    boxes.forEach(
                        box => {

                            const text =
                                box.textContent
                                    .trim()
                                    .replace(
                                        /○|●/g,
                                        ""
                                    )
                                    .trim();

                            if (
                                text ===
                                mapping[key]
                            ) {

                                const span =
                                    box.querySelector(
                                        "span"
                                    );

                                if (span) {

                                    span.textContent =
                                        strategy[key]
                                            ? "●"
                                            : "○";

                                }

                            }

                        }
                    );

                }
            );

    }


    /* =====================================================
       ZONE UI
    ===================================================== */

    function updateZonesUI(
        zones
    ) {

        if (!zones) {
            return;
        }


        const demandZones =
            document.querySelectorAll(
                ".zone.demand"
            );


        const supplyZones =
            document.querySelectorAll(
                ".zone.supply"
            );


        demandZones.forEach(
            (element, index) => {

                const zone =
                    zones.demand[index];

                if (!zone) {
                    return;
                }

                const price =
                    element.querySelector(
                        ".zone-price"
                    );

                if (price) {

                    price.textContent =
                        "Zone: " +
                        roundPrice(
                            zone.low
                        ) +
                        " - " +
                        roundPrice(
                            zone.high
                        );

                }

            }
        );


        supplyZones.forEach(
            (element, index) => {

                const zone =
                    zones.supply[index];

                if (!zone) {
                    return;
                }

                const price =
                    element.querySelector(
                        ".zone-price"
                    );

                if (price) {

                    price.textContent =
                        "Zone: " +
                        roundPrice(
                            zone.low
                        ) +
                        " - " +
                        roundPrice(
                            zone.high
                        );

                }

            }
        );

    }


    /* =====================================================
       ALERT HISTORY
    ===================================================== */

    function addAlertHistory(
        analysis
    ) {

        if (
            !analysis ||
            analysis.signal ===
            "WAITING"
        ) {

            return;

        }


        const history =
            getElement(
                "alertHistory"
            );


        if (!history) {
            return;
        }


        const empty =
            history.querySelector(
                ".empty-history"
            );

        if (empty) {
            empty.remove();
        }


        const item =
            document.createElement(
                "div"
            );


        item.className =
            "history-item";


        const symbol =
            getDisplaySymbol(
                state.symbol
            );


        const time =
            new Date()
                .toLocaleString(
                    "en-MY",
                    {
                        timeZone:
                            "Asia/Kuala_Lumpur"
                    }
                );


        item.innerHTML =

            "<strong>" +
            analysis.signal +
            "</strong> " +

            symbol +

            " | Score " +

            analysis.score +
            "/10" +

            " | Entry " +

            roundPrice(
                analysis.entry
            ) +

            " | SL " +

            roundPrice(
                analysis.stopLoss
            ) +

            " | TP " +

            roundPrice(
                analysis.takeProfit
            ) +

            "<br>" +

            "<small>" +
            time +
            "</small>";


        history.prepend(
            item
        );


        while (
            history.children.length >
            10
        ) {

            history.removeChild(
                history.lastElementChild
            );

        }

    }


    /* =====================================================
       ENGINE ERROR UI
    ===================================================== */

    function showEngineError(
        message
    ) {

        console.error(
            "[Signal Engine]",
            message
        );


        setText(
            "signalValue",
            "WAITING"
        );


        setText(
            "scoreValue",
            "0/10"
        );


        setText(
            "zoneStatus",
            "DATA ERROR"
        );

    }


    /* =====================================================
       RUN ANALYSIS
    ===================================================== */

    async function runAnalysis() {

        if (
            state.running
        ) {

            return;

        }


        state.running =
            true;


        try {

            const candles =
                await fetchBinanceCandles(
                    state.symbol,
                    state.interval,
                    MAX_CANDLES
                );


            state.candles =
                candles;


            const analysis =
                analyzeMarket(
                    candles
                );


            state.analysis =
                analysis;


            updateSignalUI(
                analysis
            );


            /*
              Alert only once per
              closed candle.
            */

            const closedCandle =
                candles[
                    candles.length - 2
                ];


            if (
                closedCandle &&
                closedCandle.time !==
                state.lastClosedCandleTime
            ) {

                state.lastClosedCandleTime =
                    closedCandle.time;


                if (
                    analysis.signal !==
                    "WAITING"
                ) {

                    addAlertHistory(
                        analysis
                    );

                }

            }

        } catch (error) {

            showEngineError(
                error.message
            );

        } finally {

            state.running =
                false;

        }

    }


    /* =====================================================
       START ENGINE
    ===================================================== */

    function startEngine() {

        if (state.timer) {

            clearInterval(
                state.timer
            );

        }


        runAnalysis();


        /*
          Check every 15 seconds.

          Signal itself only changes
          when a candle is closed.
        */

        state.timer =
            setInterval(
                runAnalysis,
                15000
            );

    }


    /* =====================================================
       CHANGE SYMBOL
    ===================================================== */

    function setSymbol(
        symbol
    ) {

        if (!symbol) {
            return;
        }


        state.symbol =
            symbol
                .toUpperCase()
                .trim();


        state.lastClosedCandleTime =
            0;


        setText(
            "symbolValue",
            getDisplaySymbol(
                state.symbol
            )
        );


        setText(
            "selectedSymbol",
            state.symbol
        );


        resetSignalUI();


        runAnalysis();

    }


    /* =====================================================
       CHANGE TIMEFRAME
    ===================================================== */

    function setTimeframe(
        interval
    ) {

        state.interval =
            normalizeInterval(
                interval
            );


        state.lastClosedCandleTime =
            0;


        resetSignalUI();


        runAnalysis();

    }


    /* =====================================================
       RESET UI
    ===================================================== */

    function resetSignalUI() {

        setText(
            "signalValue",
            "WAITING"
        );

        setText(
            "scoreValue",
            "0/10"
        );

        setText(
            "currentPrice",
            "--"
        );

        setText(
            "nearestZone",
            "--"
        );

        setText(
            "zoneStatus",
            "WAITING"
        );

        setText(
            "magnetStatus",
            "--"
        );

        setText(
            "entryPrice",
            "--"
        );

        setText(
            "stopLoss",
            "--"
        );

        setText(
            "takeProfit",
            "--"
        );

    }


    /* =====================================================
       AUTO DETECT CURRENT SYMBOL
    ===================================================== */

    function detectCurrentSymbol() {

        const selected =
            getElement(
                "assetSelect"
            );

        if (
            selected &&
            selected.value
        ) {

            return selected.value;

        }


        const symbolElement =
            getElement(
                "selectedSymbol"
            );

        if (
            symbolElement &&
            symbolElement.textContent
        ) {

            return symbolElement.textContent
                .trim();

        }


        return DEFAULT_SYMBOL;

    }


    /* =====================================================
       AUTO DETECT TIMEFRAME
    ===================================================== */

    function detectCurrentTimeframe() {

        /*
          Try common timeframe selectors.
        */

        const possibleIds = [

            "timeframeSelect",

            "intervalSelect",

            "timeframe",

            "interval"

        ];


        for (
            const id of possibleIds
        ) {

            const element =
                getElement(id);

            if (
                element &&
                element.value
            ) {

                return normalizeInterval(
                    element.value
                );

            }

        }


        return DEFAULT_INTERVAL;

    }


    /* =====================================================
       CONNECT EXISTING SELECTORS
    ===================================================== */

    function connectUI() {

        const assetSelect =
            getElement(
                "assetSelect"
            );


        if (assetSelect) {

            assetSelect.addEventListener(
                "change",
                function () {

                    setSymbol(
                        this.value
                    );

                }
            );

        }


        const loadButton =
            getElement(
                "loadSymbol"
            );


        const customInput =
            getElement(
                "customSymbol"
            );


        if (
            loadButton &&
            customInput
        ) {

            loadButton.addEventListener(
                "click",
                function () {

                    const symbol =
                        customInput.value
                            .trim()
                            .toUpperCase();


                    if (!symbol) {

                        alert(
                            "Please enter a TradingView symbol."
                        );

                        return;

                    }


                    setSymbol(
                        symbol
                    );

                }
            );

        }


        /*
          Optional timeframe selector.
          If index.html has one, the engine
          will automatically use it.
        */

        const timeframeIds = [

            "timeframeSelect",

            "intervalSelect",

            "timeframe",

            "interval"

        ];


        timeframeIds.forEach(
            id => {

                const element =
                    getElement(id);

                if (element) {

                    element.addEventListener(
                        "change",
                        function () {

                            setTimeframe(
                                this.value
                            );

                        }
                    );

                }

            }
        );

    }


    /* =====================================================
       PUBLIC API
    ===================================================== */

    window.MyTradingBotEngine = {

        version:
            ENGINE_VERSION,

        start:
            startEngine,

        analyze:
            runAnalysis,

        setSymbol:
            setSymbol,

        setTimeframe:
            setTimeframe,

        getState:
            function () {

                return {

                    symbol:
                        state.symbol,

                    interval:
                        state.interval,

                    candles:
                        state.candles,

                    analysis:
                        state.analysis

                };

            },

        analyzeCandles:
            analyzeMarket

    };


    /* =====================================================
       INITIALIZE
    ===================================================== */

    function initialize() {

        state.symbol =
            detectCurrentSymbol();

        state.interval =
            detectCurrentTimeframe();


        connectUI();


        setText(
            "symbolValue",
            getDisplaySymbol(
                state.symbol
            )
        );


        /*
          Give the page a moment to finish
          loading its TradingView widget.
        */

        setTimeout(
            function () {

                startEngine();

            },
            1000
        );

    }


    if (
        document.readyState ===
        "loading"
    ) {

        document.addEventListener(
            "DOMContentLoaded",
            initialize
        );

    } else {

        initialize();

    }

})();
