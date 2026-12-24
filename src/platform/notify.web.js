// React Native's Alert does nothing in a browser.
export const notify = (title, message) => window.alert(message ? `${title}\n${message}` : title);
