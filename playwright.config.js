const testPort=Number(process.env.PHOTOMAP_TEST_PORT||4196),testUrl='http://127.0.0.1:'+testPort
export default {use:{channel:'msedge',baseURL:testUrl},timeout:32000}

