// ============================================================
// OWAJID TRADING BOT
// API WORKER
// Cloudflare Workers
// ============================================================

import {
    analyzeMarket,
    normalizeSymbol,
    normalizeTimeframe
} from "./signal-engine.js";


// ============================================================
// CORS
// ============================================================

const CORS_HEADERS = {

    "Access-Control-Allow-Origin": "*",

    "Access-Control-Allow-Methods":
        "GET, POST, OPTIONS",

    "Access-Control-Allow-Headers":
        "Content-Type, Authorization",

    "Content-Type":
        "application/json; charset=utf-8",

    "Cache-Control":
        "no-store"
};


// ============================================================
// JSON RESPONSE
// ============================================================

function json(
    data,
    status = 200
) {

    return new Response(
        JSON.stringify(
            data,
            null,
            2
        ),
        {
            status,
            headers:
                CORS_HEADERS
        }
    );
}


// ============================================================
// OPTIONS
// ============================================================

function handleOptions() {

    return new Response(
        null,
        {
            status: 204,
            headers:
                CORS_HEADERS
        }
    );
}


// ============================================================
// HEALTH
// ============================================================

function healthResponse() {

    return {

        success: true,

        status:
            "ONLINE",

        engine: {

            name:
                "OWAJID-SMC-ENGINE",

            version:
                "2.0.0",

            status:
                "READY"
        },

        supportedMarkets: [

            "CRYPTO",

            "GOLD",

            "OIL",

            "FOREX"
        ],

        supportedTimeframes: [

            "1M",
            "3M",
            "5M",
            "15M",
            "30M",
            "1H",
            "2H",
            "4H",
            "6H",
            "8H",
            "12H",
            "1D"
        ],

        message:
            "Owajid Trading Bot Signal Engine is online.",

        timestamp:
            new Date().toISOString()
    };
}


// ============================================================
// REQUEST BODY
// ============================================================

async function readRequestData(
    request,
    url
) {

    let symbol =
        url.searchParams.get(
            "symbol"
        );


    let timeframe =
        url.searchParams.get(
            "timeframe"
        );


    /*
     * POST JSON
     */

    if (
        request.method ===
        "POST"
    ) {

        try {

            const body =
                await request.json();


            if (
                body &&
                typeof body ===
                "object"
            ) {

                symbol =
                    body.symbol ||
                    symbol;


                timeframe =
                    body.timeframe ||
                    timeframe;
            }

        } catch (error) {

            /*
             * Empty / invalid JSON
             * is ignored.
             */
        }
    }


    return {

        symbol:
            normalizeSymbol(
                symbol ||
                "BINANCE:BTCUSDT"
            ),

        timeframe:
            normalizeTimeframe(
                timeframe ||
                "15M"
            )
    };
}


// ============================================================
// MAIN WORKER
// ============================================================

export default {

    async fetch(
        request,
        env,
        ctx
    ) {

        /*
         * ----------------------------------------------------
         * OPTIONS
         * ----------------------------------------------------
         */

        if (
            request.method ===
            "OPTIONS"
        ) {

            return handleOptions();
        }


        /*
         * ----------------------------------------------------
         * URL
         * ----------------------------------------------------
         */

        const url =
            new URL(
                request.url
            );


        /*
         * ----------------------------------------------------
         * HEALTH
         * ----------------------------------------------------
         *
         * /
         * /health
         * /api
         * /api/health
         *
         * ----------------------------------------------------
         */

        if (

            url.pathname === "/" ||

            url.pathname ===
                "/health" ||

            url.pathname ===
                "/api" ||

            url.pathname ===
                "/api/health"

        ) {

            return json(
                healthResponse()
            );
        }


        /*
         * ----------------------------------------------------
         * ANALYSIS ENDPOINT
         * ----------------------------------------------------
         *
         * GET:
         *
         * /api/analyze
         *
         * Example:
         *
         * /api/analyze
         * ?symbol=BINANCE:BTCUSDT
         * &timeframe=15M
         *
         * ----------------------------------------------------
         */

        if (
            url.pathname ===
            "/api/analyze"
        ) {

            /*
             * GET + POST
             */

            if (
                request.method !==
                    "GET" &&
                request.method !==
                    "POST"
            ) {

                return json(
                    {
                        success: false,

                        error:
                            "Only GET and POST are supported."
                    },
                    405
                );
            }


            try {

                /*
                 * Read input
                 */

                const input =
                    await readRequestData(
                        request,
                        url
                    );


                /*
                 * Analyze
                 */

                const result =
                    await analyzeMarket(
                        input.symbol,
                        input.timeframe
                    );


                /*
                 * Return result
                 */

                return json(
                    result,
                    200
                );

            } catch (error) {

                console.error(
                    "OWAJID SIGNAL ENGINE ERROR:",
                    error
                );


                return json(

                    {

                        success: false,

                        engine: {

                            name:
                                "OWAJID-SMC-ENGINE",

                            version:
                                "2.0.0",

                            status:
                                "ERROR"
                        },

                        error:
                            error?.message ||
                            "Analysis failed.",

                        timestamp:
                            new Date().toISOString()
                    },

                    500
                );
            }
        }


        /*
         * ----------------------------------------------------
         * 404
         * ----------------------------------------------------
         */

        return json(

            {

                success: false,

                error:
                    "Endpoint not found.",

                availableEndpoints: [

                    "/",

                    "/health",

                    "/api/health",

                    "/api/analyze",

                    "/api/analyze?symbol=BINANCE:BTCUSDT&timeframe=15M"
                ],

                example: {

                    crypto:
                        "/api/analyze?symbol=BINANCE:BTCUSDT&timeframe=15M",

                    gold:
                        "/api/analyze?symbol=OANDA:XAUUSD&timeframe=15M",

                    oil:
                        "/api/analyze?symbol=TVC:USOIL&timeframe=15M",

                    forex:
                        "/api/analyze?symbol=OANDA:EURUSD&timeframe=15M"
                },

                timestamp:
                    new Date().toISOString()
            },

            404
        );
    }
};
