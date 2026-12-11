const { contextBridge } = require('electron');

contextBridge.exposeInMainWorld('clinicEaseConfig', {
    apiBaseUrl: 'http://192.168.1.17:3000/api',
});
