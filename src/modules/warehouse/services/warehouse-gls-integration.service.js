const soap = require('soap');

function createGLSService() {
    const WSDL = process.env.GLS_WSDL;
    let soapClient = null;

    async function getClient() {
        if (!WSDL) {
            throw new Error('GLS | Missing GLS_WSDL environment variable');
        }

        if (!soapClient) {
            soapClient = await soap.createClientAsync(WSDL);
        }

        return soapClient;
    }

    async function loginUser() {
        try {
            const client = await getClient();

            const loginData = {
                user_name: process.env.GLS_LOGIN,
                user_password: process.env.GLS_PASSWORD,
            };

            const [response] = await client.adeLoginAsync(loginData);
            const session = response?.return?.session;

            if (!session) {
                throw new Error('GLS login response does not contain session');
            }

            return session;
        } catch (error) {
            throw new Error(`GLS | Error while loginUser: ${error.message || error}`, {
                cause: error,
            });
        }
    }

    async function insertPreparingBox(requestData) {
        try {
            const client = await getClient();

            const [response] = await client.adePreparingBox_InsertAsync(requestData);

            const parcelId = response?.return?.id;

            if (!parcelId) {
                throw new Error('GLS insert response does not contain parcel id');
            }

            return parcelId;
        } catch (error) {
            throw new Error(`GLS | Error while insertPreparingBox: ${error.message || error}`, {
                cause: error,
            });
        }
    }

    async function getConsignLabel(sessionId, parcelId) {
        try {
            const client = await getClient();

            const labelData = {
                session: sessionId,
                id: parcelId,
                mode: 'roll_160x100_vertical_pdf',
            };

            const [response] = await client.adePreparingBox_GetConsignLabelsAsync(labelData);

            const labelBase64 = response?.return?.labels;

            if (!labelBase64) {
                throw new Error('GLS label response does not contain label data');
            }

            return labelBase64;
        } catch (error) {
            throw new Error(`GLS | Error while getConsignLabel: ${error.message || error}`, {
                cause: error,
            });
        }
    }

    async function getSenderAddressDictionary(sessionId) {
        try {
            const client = await getClient();

            const [response] = await client.adeSendAddr_GetDictionaryAsync({
                session: sessionId,
            });

            console.log('GLS getSenderAddressDictionary response:', response);

            return response?.return ?? [];
        } catch (error) {
            throw new Error(
                `GLS | Error while getSenderAddressDictionary: ${error.message || error}`,
                {
                    cause: error,
                },
            );
        }
    }

    async function logoutUser(sessionId) {
        try {
            const client = await getClient();

            await client.adeLogoutAsync({
                session: sessionId,
            });
        } catch (error) {
            throw new Error(`GLS | Error while logoutUser: ${error.message || error}`, {
                cause: error,
            });
        }
    }

    return {
        loginUser,
        insertPreparingBox,
        getConsignLabel,
        getSenderAddressDictionary,
        logoutUser,
    };
}

module.exports = createGLSService;
