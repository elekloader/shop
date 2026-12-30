// SPDX-License-Identifier: GPL-3.0-or-later
// Copyright (C) 2026 irpina and the elekloader contributors.
// Part of elekloader, https://github.com/elekloader/elekloader (see NOTICE).
// The kit's messages between a page and its builder worker, and the replies the page gets back. Nothing here names
// a website: any site serves the kit's worker and its catalog, and talks to it in these messages.
//
// A call is { id, call, args, data }. `call` is one of the bridge's calls (web/bridge.py's names: set_stock, add_mod,
// remove_mod, mods, tick, read_drive, check, version, build, info) or one of the kit's own: init, which loads the site's catalog
// and its cores, and add_catalog_mod, which adds a mod the catalog lists. The worker answers { id, log } for each
// line while a build runs, then { id, ok: true, result } or { id, ok: false, error }.
//
// PROTOCOL changes when a call or a reply changes shape; init's reply carries it, so a page knows what it talks to.
export const PROTOCOL = 2

                                                                                                   
                                                                                                                                       

/** A device, as the bridge describes it (bridge.ts device()). */
                      
                                                                                                           
                                                                                  
                                                                                                       
 
                                                                                            
/** init's reply: the protocol, the engine's version, the catalog loaded and its cores, and the bridge's info. */
                                                                                                                                

/** The stock file: known by its hash (device name, OS version, the device), or refused with the words why. */
                   
                                                                                                   
                                                                                               

/** A mod in the builder's list: the catalog's cores (builtin), the catalog mods added, and the user's own files. */
                   
                                                                                         
                                                                                                                         
                                                                                                           
                                                                                                                     
                                                                                                                    
                                                          
                         
 
                                                                                       
                                                                                                            
                                                                                                                         
                                                                                                        
                                                                        

/** The unit's /mods/.store, and its .units where the loader keeps one (READ over TELOS: telos.ts readFile), as base64. */
                                                                 
                                                                                               
/** Whether the mod data the unit's .store keeps carries over to the build (docs/DRIVE-CARRY.md): why not, and whether
 * the lockfile given knows the build on the unit. */
                                                                        
/** What check and build take beside the mods: the lockfile the last build for this unit gave (Built.store), and the
 * unit's .store. */
                                                                 

/** The builder's log: each line with its time in seconds from the start of the build. */
                                    
/** A built file, with its bytes as the page's own copy. */
                                                                                                     
                     
                                                                                                                 
                                                   
                                                                           
 
                                                                                   
                                             
