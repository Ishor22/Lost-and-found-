'use strict';
// Keeps old bookmarks such as /admin/#/users working.
sessionStorage.removeItem('fl_admin_token'); // from the former separate admin login
location.replace('/#/admin' + (location.hash.slice(1) || '/overview'));
